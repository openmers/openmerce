import { deleteShippingMethod } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.shippingMethods.delete`: 409 `CONFLICT` when a cart or order shipping line references it. */
export const deleteShippingMethodRoute = base.admin.shippingMethods.delete.handler(
  async ({ input, context }) => {
    const deleted = await deleteShippingMethod(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...deleted }
  },
)
