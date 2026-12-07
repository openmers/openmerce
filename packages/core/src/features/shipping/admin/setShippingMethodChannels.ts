import { shippingMethodChannels, shippingMethods } from "@openmers/db"
import { eq } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  mapShippingMethodWriteError,
  resolveChannelIds,
  shippingMethodChangedJob,
  shippingMethodChannelStatements,
} from "./statements"
import {
  auditActorOf,
  type SetShippingMethodChannelsInput,
  type ShippingMethodAdminCtx,
  ShippingMethodAdminError,
} from "./types"

/**
 * Replaces the method's channel set in one `atomic()`: the old links are deleted and the resolved set
 * is inserted. An empty `channelIds` is allowed and means the method is offered nowhere.
 */
export async function setShippingMethodChannels(
  ctx: ShippingMethodAdminCtx,
  input: SetShippingMethodChannelsInput,
): Promise<{ publicId: string; channelIds: string[] }> {
  const p = ctx.platform
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const row = (
    await p.db
      .select({ id: shippingMethods.id })
      .from(shippingMethods)
      .where(eq(shippingMethods.publicId, input.publicId))
      .limit(1)
  )[0]
  if (!row) throw new ShippingMethodAdminError("NOT_FOUND", "shipping method not found")

  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db
        .delete(shippingMethodChannels)
        .where(eq(shippingMethodChannels.shippingMethodId, row.id))
        .toSQL(),
      ...shippingMethodChannelStatements(input.publicId, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "settings:write",
          entityType: "shipping_method",
          entityPublicId: input.publicId,
          channelId: ctx.channel.id,
          after: { publicId: input.publicId, channelIds: channelPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
      enqueueStatement(p.db, shippingMethodChangedJob(input.publicId, ctx.requestId), ctx.now),
    ])
  } catch (error) {
    mapShippingMethodWriteError(error)
  }
  return { publicId: input.publicId, channelIds: channelPublicIds }
}
