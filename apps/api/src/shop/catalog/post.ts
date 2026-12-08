import { getShopPost } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.post`: one published, dated, channel-visible post; unknown slug 404. */
export const getCatalogPost = base.shop.catalog.post.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const post = await getShopPost(ctx, input.slug)
  if (!post) throw new ORPCError("NOT_FOUND", { message: "post not found" })
  return post
})
