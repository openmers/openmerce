import { createFacetValue } from "@openmers/core"
import { base } from "../../../orpc/base"
import { assertRecordAccess } from "../../accessScope"

/** `admin.facets.values.create`: a value under the facet, linked to the caller's channel. */
export const createFacetValueRoute = base.admin.facets.values.create.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "facets", input.facetCode)
    const created = await createFacetValue(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...created }
  },
)
