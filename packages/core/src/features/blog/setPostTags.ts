import { posts, postTagLinks } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../platform"
import { auditStatement } from "../audit"
import { mapPostWriteError, purgeBlog, resolveTagIds } from "./statements"
import { auditActorOf, type PostAdminCtx, PostError, type SetPostTagsInput } from "./types"

/** Replaces the post's tag set in one `atomic()`; an empty list clears the post's tags. */
export async function setPostTags(
  ctx: PostAdminCtx,
  input: SetPostTagsInput,
): Promise<{ publicId: string; tagIds: string[] }> {
  const p = ctx.platform
  const tagIds = await resolveTagIds(p.db, input.tagIds)
  const row = (
    await p.db
      .select({ id: posts.id })
      .from(posts)
      .where(and(eq(posts.publicId, input.publicId), isNull(posts.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new PostError("NOT_FOUND", "post not found")

  const linkStatements: AtomicStatement[] = tagIds.map((tagId) =>
    sqlStatement(sql`INSERT INTO ${postTagLinks} ("post_id", "tag_id", "created_at")
      SELECT ${row.id}, ${tagId}, ${ctx.now}
      WHERE NOT EXISTS (SELECT 1 FROM ${postTagLinks}
        WHERE "post_id" = ${row.id} AND "tag_id" = ${tagId})`),
  )

  const tagPublicIds = [...input.tagIds]
  try {
    await p.atomic([
      p.db.delete(postTagLinks).where(eq(postTagLinks.postId, row.id)).toSQL(),
      ...linkStatements,
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "post",
          entityPublicId: input.publicId,
          channelId: ctx.channel.id,
          after: { publicId: input.publicId, tagIds: tagPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ])
  } catch (error) {
    mapPostWriteError(error)
  }
  await purgeBlog(p)
  return { publicId: input.publicId, tagIds: tagPublicIds }
}
