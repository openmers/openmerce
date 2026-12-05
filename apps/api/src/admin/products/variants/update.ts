import { updateVariant } from "@openmers/core"
import { base } from "../../../orpc/base"

/** `admin.products.variants.update`: conditional on `version`; 409 `CONFLICT` on conflict. */
export const updateVariantRoute = base.admin.products.variants.update.handler(
  async ({ input, context }) => {
    const updated = await updateVariant(context.ctx, input)
    return { ok: true as const, ...updated }
  },
)
