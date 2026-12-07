import { getPaymentMethod } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

/** `admin.paymentMethods.get`: 404 if unknown. */
export const getPaymentMethodRoute = base.admin.paymentMethods.get.handler(
  async ({ input, context }) => {
    const method = await getPaymentMethod(context.ctx, input.code)
    if (!method) throw new ORPCError("NOT_FOUND", { message: "payment method not found" })
    return method
  },
)
