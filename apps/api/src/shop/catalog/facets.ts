import { facetCounts } from "@openmers/core"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.facets`: product count per public facet value (read session). */
export const listCatalogFacets = base.shop.catalog.facets.handler(async ({ input, context }) => ({
  items: await facetCounts({ ...context.ctx, platform: readOnlyPlatform(context.platform) }, input),
}))
