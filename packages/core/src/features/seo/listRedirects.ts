import { redirects } from "@openmers/db"
import { and, desc, eq, like, lt, or, type SQL } from "drizzle-orm"
import { decodeRedirectCursor, encodeRedirectCursor } from "./cursor"
import type { RedirectListItem, RedirectSource, RedirectStatus, SeoAdminCtx } from "./types"

export type ListRedirectsInput = {
  cursor?: string
  limit?: number
  /** Case-insensitive substring filter on the source path. */
  q?: string
}

export const REDIRECT_PAGE_DEFAULT = 50
export const REDIRECT_PAGE_MAX = 100

export function redirectPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? REDIRECT_PAGE_DEFAULT), REDIRECT_PAGE_MAX)
}

/** Keyset page over the request channel's redirects, `(updated_at, from_path)` descending. */
export async function listRedirects(
  ctx: Pick<SeoAdminCtx, "platform" | "channel">,
  input: ListRedirectsInput = {},
): Promise<{ items: RedirectListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = redirectPageSize(input.limit)
  const filters: SQL[] = [eq(redirects.channelId, ctx.channel.id)]
  if (input.q) filters.push(like(redirects.fromPath, `%${input.q.trim()}%`))
  if (input.cursor) {
    const cursor = decodeRedirectCursor(input.cursor)
    const older = lt(redirects.updatedAt, cursor.updatedAt)
    const tie = and(
      eq(redirects.updatedAt, cursor.updatedAt),
      lt(redirects.fromPath, cursor.fromPath),
    )
    filters.push(or(older, tie) as SQL)
  }
  const rows = await db
    .select({
      fromPath: redirects.fromPath,
      toPath: redirects.toPath,
      status: redirects.status,
      source: redirects.source,
      hits: redirects.hits,
      createdAt: redirects.createdAt,
      updatedAt: redirects.updatedAt,
    })
    .from(redirects)
    .where(and(...filters))
    .orderBy(desc(redirects.updatedAt), desc(redirects.fromPath))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map((row) => ({
      fromPath: row.fromPath,
      toPath: row.toPath,
      status: row.status as RedirectStatus,
      source: row.source as RedirectSource,
      hits: Number(row.hits),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
    nextCursor: rows.length > limit && last ? encodeRedirectCursor(last) : null,
  }
}
