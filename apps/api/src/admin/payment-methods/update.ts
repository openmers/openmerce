import { updatePaymentMethod } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.paymentMethods.update`: unknown handler/checker codes are 400 `INVALID_INPUT`. */
export const updatePaymentMethodRoute = base.admin.paymentMethods.update.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "paymentMethods", input.code)
    const updated = await updatePaymentMethod(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...updated }
  },
)
