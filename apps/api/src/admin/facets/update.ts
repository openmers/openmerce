import { updateFacet } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.facets.update`: changes the code, private flag or translations. */
export const updateFacetRoute = base.admin.facets.update.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "facets", input.code)
    const updated = await updateFacet(context.ctx, input)
    context.invalidateCommerce?.()
    return { ok: true as const, ...updated }
  },
)
