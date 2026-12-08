import { posts } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../platform"
import { auditStatement } from "../audit"
import { mapPostWriteError, postVersionGuard, purgeBlog } from "./statements"
import { auditActorOf, type PostAdminCtx, PostError } from "./types"

/** Soft delete (sets `deleted_at`), versioned like other writes; the post is gone from the storefront. */
export async function deletePost(
  ctx: PostAdminCtx,
  input: { publicId: string; version: number },
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const next = input.version + 1
  const guard = postVersionGuard(input.publicId, input.version)
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "pages:delete",
        entityType: "post",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, deleted: true, version: next },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .update(posts)
      .set({ deletedAt: ctx.now, version: next, updatedAt: ctx.now })
      .where(
        and(
          eq(posts.publicId, input.publicId),
          eq(posts.version, input.version),
          isNull(posts.deletedAt),
        ),
      )
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      const row = (
        await p.db
          .select({ id: posts.id })
          .from(posts)
          .where(and(eq(posts.publicId, input.publicId), isNull(posts.deletedAt)))
          .limit(1)
      )[0]
      if (!row) throw new PostError("NOT_FOUND", "post not found")
      throw new PostError("CONFLICT", "post was changed by another request")
    }
  } catch (error) {
    if (error instanceof PostError) throw error
    mapPostWriteError(error)
  }
  await purgeBlog(p)
  return { publicId: input.publicId, version: next }
}
