import { getShippingMethod } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.shippingMethods.get`: 404 if unknown. */
export const getShippingMethodRoute = base.admin.shippingMethods.get.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "shippingMethods", input.publicId)
    const method = await getShippingMethod(context.ctx, input.publicId)
    if (!method) throw new ORPCError("NOT_FOUND", { message: "shipping method not found" })
    return method
  },
)
