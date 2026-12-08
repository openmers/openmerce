import { listShopPosts } from "@openmers/core"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.posts`: newest published posts, optionally filtered by tag slug. */
export const listCatalogPosts = base.shop.catalog.posts.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  return listShopPosts(ctx, input)
})
