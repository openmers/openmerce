import { redirects } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { auditStatement } from "../audit"
import { REDIRECTS } from "../cache"
import { normalizePath } from "./normalizePath"
import {
  auditActorOf,
  type CreateRedirectInput,
  type RedirectSource,
  type RedirectStatus,
  type SeoAdminCtx,
  SeoAdminError,
} from "./types"

function statusOf(value: RedirectStatus | undefined): RedirectStatus {
  const status = value ?? 301
  if (status !== 301 && status !== 302) {
    throw new SeoAdminError("INVALID_INPUT", "status must be 301 or 302")
  }
  return status
}

const SOURCES: readonly RedirectSource[] = ["manual", "import", "auto"]

function sourceOf(value: RedirectSource | undefined): RedirectSource {
  const source = value ?? "manual"
  if (!SOURCES.includes(source)) throw new SeoAdminError("INVALID_INPUT", "invalid source")
  return source
}

function mapWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /redirects/i.test(message)) {
    throw new SeoAdminError("CONFLICT", "a redirect for this path already exists")
  }
  throw error
}

/**
 * Redirect + audit in one `atomic()`, with chains collapsed: rows that pointed at the new source now
 * point where the new redirect goes, and a target that is itself a source resolves to its target.
 */
export async function createRedirect(
  ctx: SeoAdminCtx,
  input: CreateRedirectInput,
  options: { purge?: boolean } = {},
): Promise<{ fromPath: string; toPath: string; status: RedirectStatus }> {
  const p = ctx.platform
  const db = p.db
  const fromPath = normalizePath(input.fromPath)
  const requested = normalizePath(input.toPath)
  const status = statusOf(input.status)
  const source = sourceOf(input.source)
  if (fromPath === requested) {
    throw new SeoAdminError("INVALID_INPUT", "source and target cannot be the same path")
  }

  const existing = (
    await db
      .select({ fromPath: redirects.fromPath })
      .from(redirects)
      .where(and(eq(redirects.channelId, ctx.channel.id), eq(redirects.fromPath, fromPath)))
      .limit(1)
  )[0]
  if (existing) throw new SeoAdminError("CONFLICT", "a redirect for this path already exists")

  const forwarded = (
    await db
      .select({ toPath: redirects.toPath })
      .from(redirects)
      .where(and(eq(redirects.channelId, ctx.channel.id), eq(redirects.fromPath, requested)))
      .limit(1)
  )[0]
  const toPath = forwarded ? forwarded.toPath : requested
  if (toPath === fromPath) {
    throw new SeoAdminError("INVALID_INPUT", "redirect would point to itself")
  }

  const exists = sql`EXISTS (SELECT 1 FROM ${redirects}
    WHERE ${redirects.channelId} = ${ctx.channel.id} AND ${redirects.fromPath} = ${fromPath})`
  const stmts = [
    db
      .update(redirects)
      .set({ toPath, updatedAt: ctx.now })
      .where(and(eq(redirects.channelId, ctx.channel.id), eq(redirects.toPath, fromPath)))
      .toSQL(),
    db
      .insert(redirects)
      .values({
        channelId: ctx.channel.id,
        fromPath,
        toPath,
        status,
        source,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    auditStatement(
      db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "redirect",
        entityPublicId: fromPath,
        channelId: ctx.channel.id,
        after: { fromPath, toPath, status, source },
        requestId: ctx.requestId,
      },
      ctx.now,
      exists,
    ),
  ]

  try {
    await p.atomic(stmts)
  } catch (error) {
    mapWriteError(error)
  }
  if (options.purge !== false) await p.purge([REDIRECTS])
  return { fromPath, toPath, status }
}
