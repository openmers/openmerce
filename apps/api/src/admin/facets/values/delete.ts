import { deleteFacetValue } from "@openmers/core"
import { base } from "../../../orpc/base"
import { assertRecordAccess, facetValueKey } from "../../accessScope"

/** `admin.facets.values.delete`: 409 `CONFLICT` when a product or variant still uses it. */
export const deleteFacetValueRoute = base.admin.facets.values.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(
      context,
      procedure,
      "facetValues",
      facetValueKey(input.facetCode, input.code),
    )
    const deleted = await deleteFacetValue(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...deleted }
  },
)
