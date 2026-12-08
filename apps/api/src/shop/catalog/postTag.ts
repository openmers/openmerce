import { getShopPostTag } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.postTag`: tag heading + alternates for a tag with published posts; unknown 404. */
export const getCatalogPostTag = base.shop.catalog.postTag.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const tag = await getShopPostTag(ctx, input.slug)
  if (!tag) throw new ORPCError("NOT_FOUND", { message: "tag not found" })
  return tag
})
