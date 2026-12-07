import { listShippingMethods } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.shippingMethods.list`: methods linked to the request channel, plus unassigned ones. */
export const listShippingMethodsRoute = base.admin.shippingMethods.list.handler(
  ({ input, context }) => listShippingMethods(context.ctx, input),
)
