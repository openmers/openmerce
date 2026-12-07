import { updatePromotion } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.promotions.update`: conditional on `version`; 409 `CONFLICT` on conflict. */
export const updatePromotionRoute = base.admin.promotions.update.handler(
  async ({ input, context }) => {
    const updated = await updatePromotion(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...updated }
  },
)
