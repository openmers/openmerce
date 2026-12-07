import { getProduct } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { adminScope, assertRecordAccess } from "../accessScope"

/** `admin.products.get`: normalized read; deleted, unknown or out-of-policy product 404. */
export const getProductRoute = base.admin.products.get.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "products", input.publicId)
    const product = await getProduct(
      context.ctx,
      input.publicId,
      await adminScope(context, "products"),
    )
    if (!product) throw new ORPCError("NOT_FOUND", { message: "ürün bulunamadı" })
    return product
  },
)
