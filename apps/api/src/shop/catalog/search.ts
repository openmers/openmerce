import { search } from "@openmers/core"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.search`: FTS5 prefix search on folded text (read session). */
export const searchCatalog = base.shop.catalog.search.handler(async ({ input, context }) => {
  const page = await search({ ...context.ctx, platform: readOnlyPlatform(context.platform) }, input)
  for (const item of page.items) context.cacheParams.products.push(item.product)
  return page
})
