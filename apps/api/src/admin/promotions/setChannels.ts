import { setPromotionChannels } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.promotions.setChannels`: replaces the set; an empty list means it runs nowhere. */
export const setPromotionChannelsRoute = base.admin.promotions.setChannels.handler(
  async ({ input, context }) => {
    const result = await setPromotionChannels(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...result }
  },
)
