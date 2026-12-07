import { updateShippingMethod } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.shippingMethods.update`: unknown references are 400 `INVALID_INPUT`. */
export const updateShippingMethodRoute = base.admin.shippingMethods.update.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "shippingMethods", input.publicId)
    const updated = await updateShippingMethod(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...updated }
  },
)
