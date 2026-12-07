import { setPromotionChannels } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.promotions.setChannels`: replaces the set; an empty list means it runs nowhere. */
export const setPromotionChannelsRoute = base.admin.promotions.setChannels.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "promotions", input.publicId, input.channelIds)
    const result = await setPromotionChannels(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)
