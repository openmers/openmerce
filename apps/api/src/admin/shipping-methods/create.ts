import { createShippingMethod } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.shippingMethods.create`: linked to the caller's channel by default. */
export const createShippingMethodRoute = base.admin.shippingMethods.create.handler(
  async ({ input, context }) => {
    const created = await createShippingMethod(context.ctx, {
      ...input,
      calculatorArgs: input.calculatorArgs ?? {},
    })
    context.invalidateCommerce?.()
    return { ok: true as const, ...created }
  },
)
