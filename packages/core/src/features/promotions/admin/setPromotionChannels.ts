import { promotionChannels, promotions } from "@openmers/db"
import { eq } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  mapPromotionWriteError,
  promotionChangedJob,
  promotionChannelStatements,
  resolveChannelIds,
} from "./statements"
import {
  auditActorOf,
  type PromotionAdminCtx,
  PromotionAdminError,
  type SetPromotionChannelsInput,
} from "./types"

/**
 * Replaces the promotion's channel set in one `atomic()`: the old links are deleted and the resolved
 * set is inserted. An empty `channelIds` is allowed and means the promotion runs on no channel.
 */
export async function setPromotionChannels(
  ctx: PromotionAdminCtx,
  input: SetPromotionChannelsInput,
): Promise<{ publicId: string; channelIds: string[] }> {
  const p = ctx.platform
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const row = (
    await p.db
      .select({ id: promotions.id })
      .from(promotions)
      .where(eq(promotions.publicId, input.publicId))
      .limit(1)
  )[0]
  if (!row) throw new PromotionAdminError("NOT_FOUND", "promotion not found")

  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db.delete(promotionChannels).where(eq(promotionChannels.promotionId, row.id)).toSQL(),
      ...promotionChannelStatements(input.publicId, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "promotions:write",
          entityType: "promotion",
          entityPublicId: input.publicId,
          channelId: ctx.channel.id,
          after: { publicId: input.publicId, channelIds: channelPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
      enqueueStatement(p.db, promotionChangedJob(input.publicId, ctx.requestId), ctx.now),
    ])
  } catch (error) {
    mapPromotionWriteError(error)
  }
  return { publicId: input.publicId, channelIds: channelPublicIds }
}
