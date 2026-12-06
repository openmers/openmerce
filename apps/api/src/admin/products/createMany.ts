import { CatalogError, createProduct } from "@openmers/core"
import { base } from "../../orpc/base"

/**
 * `admin.products.createMany`: runs the single-product core function per entry in this one request, so a
 * bad entry reports its code and the rest still commit.
 */
export const createProductsRoute = base.admin.products.createMany.handler(
  async ({ input, context }) => {
    const results = []
    for (const [index, item] of input.items.entries()) {
      try {
        const created = await createProduct(context.ctx, item)
        results.push({ ok: true as const, index, value: { ok: true as const, ...created } })
      } catch (error) {
        if (!(error instanceof CatalogError)) throw error
        results.push({ ok: false as const, index, code: error.code, message: error.message })
      }
    }
    return results
  },
)
