import { deleteProduct } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.products.delete`: soft delete, conditional on `version`; `products:delete`. */
export const deleteProductRoute = base.admin.products.delete.handler(async ({ input, context }) => {
  const deleted = await deleteProduct(context.ctx, input)
  return { ok: true as const, ...deleted }
})
