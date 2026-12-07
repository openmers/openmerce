import { listFacets } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.facets.list`: facets linked to the request channel, plus unassigned ones. */
export const listFacetsRoute = base.admin.facets.list.handler(({ input, context }) =>
  listFacets(context.ctx, input),
)
