import { deletePromotion } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.promotions.delete`: 409 `CONFLICT` when the promotion has usage or order references. */
export const deletePromotionRoute = base.admin.promotions.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "promotions", input.publicId)
    const deleted = await deletePromotion(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...deleted }
  },
)
