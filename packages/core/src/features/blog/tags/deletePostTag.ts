import { postTagLinks, postTags } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, affected, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { purgeBlog } from "../statements"
import { auditActorOf, type PostAdminCtx, PostError } from "../types"
import { mapTagWriteError, tagVersionGuard } from "./statements"

/** Soft delete (sets `deleted_at`) and drops the tag's post links; versioned like other writes. */
export async function deletePostTag(
  ctx: PostAdminCtx,
  input: { publicId: string; version: number },
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const next = input.version + 1
  const guard = tagVersionGuard(input.publicId, input.version)
  const stmts: AtomicStatement[] = [
    sqlStatement(sql`DELETE FROM ${postTagLinks}
      WHERE ${postTagLinks.tagId} = (
        SELECT ${postTags.id} FROM ${postTags} WHERE ${postTags.publicId} = ${input.publicId}
      ) AND ${guard}`),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "pages:delete",
        entityType: "post_tag",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, deleted: true, version: next },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .update(postTags)
      .set({ deletedAt: ctx.now, version: next, updatedAt: ctx.now })
      .where(
        and(
          eq(postTags.publicId, input.publicId),
          eq(postTags.version, input.version),
          isNull(postTags.deletedAt),
        ),
      )
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new PostError("CONFLICT", "tag was changed by another request")
    }
  } catch (error) {
    if (error instanceof PostError) throw error
    mapTagWriteError(error)
  }
  await purgeBlog(p)
  return { publicId: input.publicId, version: next }
}
