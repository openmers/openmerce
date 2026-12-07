import { createPaymentMethod } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.paymentMethods.create`: linked to the caller's channel by default. */
export const createPaymentMethodRoute = base.admin.paymentMethods.create.handler(
  async ({ input, context }) => {
    const created = await createPaymentMethod(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...created }
  },
)
