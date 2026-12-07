import { createFacet } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.facets.create`: linked to the caller's channel by default. */
export const createFacetRoute = base.admin.facets.create.handler(async ({ input, context }) => {
  const created = await createFacet(context.ctx, input)
  context.invalidateCommerce?.()
  return { ok: true as const, ...created }
})
