import { getShopCollection } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.collection`: one channel-visible collection page model; unknown slug 404. */
export const getCatalogCollection = base.shop.catalog.collection.handler(
  async ({ input, context }) => {
    const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
    const collection = await getShopCollection(ctx, input.slug)
    if (!collection) throw new ORPCError("NOT_FOUND", { message: "koleksiyon bulunamadı" })
    return collection
  },
)
