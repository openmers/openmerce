import { sitemap } from "@openmers/core"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.sitemap`: one cursor page of channel-visible sitemap entries. */
export const getCatalogSitemap = base.shop.catalog.sitemap.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  return sitemap(ctx, input, context.ctx.now)
})
