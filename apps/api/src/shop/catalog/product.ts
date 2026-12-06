import { getProductView } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { readOnlyPlatform } from "./readOnlyPlatform"

/** `shop.catalog.product`: one `product_view` row (read session); unknown/unpublished/other channel 404. */
export const getCatalogProduct = base.shop.catalog.product.handler(async ({ input, context }) => {
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const product = await getProductView(ctx, input.slug)
  if (!product) throw new ORPCError("NOT_FOUND", { message: "ürün bulunamadı" })
  const publicId = product.product
  if (typeof publicId === "string") context.cacheParams.products.push(publicId)
  return { product }
})
