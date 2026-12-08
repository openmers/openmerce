import { pages } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../platform"
import { auditStatement } from "../audit"
import { mapPageWriteError, pageVersionGuard, purgePages } from "./statements"
import { auditActorOf, type PageAdminCtx, PageError } from "./types"

/** Soft delete (sets `deleted_at`), versioned like other writes; the page is gone from the storefront. */
export async function deletePage(
  ctx: PageAdminCtx,
  input: { publicId: string; version: number },
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const next = input.version + 1
  const guard = pageVersionGuard(input.publicId, input.version)
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "pages:delete",
        entityType: "page",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, deleted: true, version: next },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .update(pages)
      .set({ deletedAt: ctx.now, version: next, updatedAt: ctx.now })
      .where(
        and(
          eq(pages.publicId, input.publicId),
          eq(pages.version, input.version),
          isNull(pages.deletedAt),
        ),
      )
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      const row = (
        await p.db
          .select({ id: pages.id })
          .from(pages)
          .where(and(eq(pages.publicId, input.publicId), isNull(pages.deletedAt)))
          .limit(1)
      )[0]
      if (!row) throw new PageError("NOT_FOUND", "page not found")
      throw new PageError("CONFLICT", "page was changed by another request")
    }
  } catch (error) {
    if (error instanceof PageError) throw error
    mapPageWriteError(error)
  }
  await purgePages(p)
  return { publicId: input.publicId, version: next }
}
