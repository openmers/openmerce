import { updateFacetValue } from "@openmers/core"
import { base } from "../../../orpc/base"
import { assertRecordAccess, facetValueKey } from "../../accessScope"

/** `admin.facets.values.update`: changes the value code or its translations. */
export const updateFacetValueRoute = base.admin.facets.values.update.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(
      context,
      procedure,
      "facetValues",
      facetValueKey(input.facetCode, input.code),
    )
    const updated = await updateFacetValue(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...updated }
  },
)
