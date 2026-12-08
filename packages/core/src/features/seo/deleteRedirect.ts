import { redirects } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { affected } from "../../platform"
import { auditStatement } from "../audit"
import { REDIRECTS } from "../cache"
import { normalizePath } from "./normalizePath"
import { auditActorOf, type SeoAdminCtx, SeoAdminError } from "./types"

/** Deletes one channel redirect and records the audit entry only when the row existed. */
export async function deleteRedirect(
  ctx: SeoAdminCtx,
  input: { fromPath: string },
): Promise<{ fromPath: string }> {
  const p = ctx.platform
  const fromPath = normalizePath(input.fromPath)
  const exists = sql`EXISTS (SELECT 1 FROM ${redirects}
    WHERE ${redirects.channelId} = ${ctx.channel.id} AND ${redirects.fromPath} = ${fromPath})`
  const stmts = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "redirect",
        entityPublicId: fromPath,
        channelId: ctx.channel.id,
        after: { fromPath, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      exists,
    ),
    p.db
      .delete(redirects)
      .where(and(eq(redirects.channelId, ctx.channel.id), eq(redirects.fromPath, fromPath)))
      .toSQL(),
  ]
  const result = await p.atomic(stmts)
  if (!affected(result, 1)) throw new SeoAdminError("NOT_FOUND", "redirect not found")
  await p.purge([REDIRECTS])
  return { fromPath }
}
