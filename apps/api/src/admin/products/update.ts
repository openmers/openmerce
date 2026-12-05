import { updateProduct } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.products.update`: conditional on `version`; 409 `CONFLICT` on conflict. */
export const updateProductRoute = base.admin.products.update.handler(async ({ input, context }) => {
  const updated = await updateProduct(context.ctx, input)
  return { ok: true as const, ...updated }
})
