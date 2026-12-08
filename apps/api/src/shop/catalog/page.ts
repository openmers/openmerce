import { getShopPage } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.page`: one published, channel-visible page model; unknown slug 404. */
export const getCatalogPage = base.shop.catalog.page.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const page = await getShopPage(ctx, input.slug)
  if (!page) throw new ORPCError("NOT_FOUND", { message: "page not found" })
  return page
})
