import { createPromotion } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.promotions.create`: linked to the caller's channel by default. */
export const createPromotionRoute = base.admin.promotions.create.handler(
  async ({ input, context }) => {
    const created = await createPromotion(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...created }
  },
)
