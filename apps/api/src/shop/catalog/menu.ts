import { getShopMenu } from "@openmers/core"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/**
 * `shop.catalog.menu`: the current channel's menu with resolved storefront hrefs. A broken or
 * invisible target is dropped with its children; an unknown handle reads as an empty menu.
 */
export const getCatalogMenu = base.shop.catalog.menu.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const menu = await getShopMenu(ctx, input.handle, input.lang, context.ctx.now)
  if (!menu) return { handle: input.handle, items: [] }
  context.cacheParams.menu = menu.publicId
  return { handle: menu.handle, items: menu.items }
})
