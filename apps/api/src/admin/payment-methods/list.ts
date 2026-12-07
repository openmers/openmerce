import { listPaymentMethods } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.paymentMethods.list`: methods linked to the request channel, plus unassigned ones. */
export const listPaymentMethodsRoute = base.admin.paymentMethods.list.handler(
  ({ input, context }) => listPaymentMethods(context.ctx, input),
)
