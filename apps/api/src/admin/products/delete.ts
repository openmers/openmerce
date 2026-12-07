import { deleteProduct } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.products.delete`: soft delete, conditional on `version`; `products:delete`. */
export const deleteProductRoute = base.admin.products.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "products", input.publicId)
    const deleted = await deleteProduct(context.ctx, input)
    return { ok: true as const, ...deleted }
  },
)
