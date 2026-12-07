import { deletePromotion } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.promotions.delete`: 409 `CONFLICT` when the promotion has usage or order references. */
export const deletePromotionRoute = base.admin.promotions.delete.handler(
  async ({ input, context }) => {
    const deleted = await deletePromotion(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...deleted }
  },
)
