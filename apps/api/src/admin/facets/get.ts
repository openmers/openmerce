import { getFacet } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.facets.get`: 404 if unknown. */
export const getFacetRoute = base.admin.facets.get.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "facets", input.code)
    const facet = await getFacet(context.ctx, input.code)
    if (!facet) throw new ORPCError("NOT_FOUND", { message: "facet not found" })
    return facet
  },
)
