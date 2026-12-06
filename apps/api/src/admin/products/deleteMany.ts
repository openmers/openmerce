import { CatalogError, deleteProduct } from "@openmers/core"
import { base } from "../../orpc/base"

/**
 * `admin.products.deleteMany`: soft-deletes each entry through the single-product core function. A missing
 * or version-stale entry returns its code; the rest of the batch still commits.
 */
export const deleteProductsRoute = base.admin.products.deleteMany.handler(
  async ({ input, context }) => {
    const results = []
    for (const [index, item] of input.items.entries()) {
      try {
        const deleted = await deleteProduct(context.ctx, item)
        results.push({ ok: true as const, index, value: { ok: true as const, ...deleted } })
      } catch (error) {
        if (!(error instanceof CatalogError)) throw error
        results.push({ ok: false as const, index, code: error.code, message: error.message })
      }
    }
    return results
  },
)
