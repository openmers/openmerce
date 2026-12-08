import { postChannels, posts } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import { auditStatement } from "../audit"
import {
  mapPostWriteError,
  postChannelStatements,
  purgeBlog,
  resolveChannelIds,
} from "./statements"
import { auditActorOf, type PostAdminCtx, PostError, type SetPostChannelsInput } from "./types"

/** Replaces the post's channel set in one `atomic()`. An empty list hides the post everywhere. */
export async function setPostChannels(
  ctx: PostAdminCtx,
  input: SetPostChannelsInput,
): Promise<{ publicId: string; channelIds: string[] }> {
  const p = ctx.platform
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const row = (
    await p.db
      .select({ id: posts.id })
      .from(posts)
      .where(and(eq(posts.publicId, input.publicId), isNull(posts.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new PostError("NOT_FOUND", "post not found")

  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db.delete(postChannels).where(eq(postChannels.postId, row.id)).toSQL(),
      ...postChannelStatements(input.publicId, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "post",
          entityPublicId: input.publicId,
          channelId: ctx.channel.id,
          after: { publicId: input.publicId, channelIds: channelPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ])
  } catch (error) {
    mapPostWriteError(error)
  }
  await purgeBlog(p)
  return { publicId: input.publicId, channelIds: channelPublicIds }
}
