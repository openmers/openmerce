import { deleteFacet, getFacet } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess, facetValueKey } from "../accessScope"

/** `admin.facets.delete`: 409 `CONFLICT` when a product or variant still uses one of its values. */
export const deleteFacetRoute = base.admin.facets.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "facets", input.code)
    // Values carry their own channels; deleting the facet deletes them too.
    for (const value of (await getFacet(context.ctx, input.code))?.values ?? []) {
      const key = facetValueKey(input.code, value.code)
      await assertRecordAccess(context, procedure, "facetValues", key)
    }
    const deleted = await deleteFacet(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...deleted }
  },
)
