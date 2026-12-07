import { deletePaymentMethod } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.paymentMethods.delete`: 409 `CONFLICT` when a payment, pending payment or reservation uses it. */
export const deletePaymentMethodRoute = base.admin.paymentMethods.delete.handler(
  async ({ input, context }) => {
    const deleted = await deletePaymentMethod(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...deleted }
  },
)
