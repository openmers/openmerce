import { contract } from "@openmers/contract"
import { getProductView } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.product
const out = shopOutput(shape)

/** `GET /api/catalog/product`: one `product_view` row (read session); unknown/unpublished/other channel 404. */
export const productRoute = new Hono<RpcEnv>().get("/product", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const product = await getProductView(ctx, c.req.valid("query").slug)
  if (!product) throw new ORPCError("NOT_FOUND", { message: "ürün bulunamadı" })
  const publicId = product.product
  if (typeof publicId === "string") context.cacheParams.products.push(publicId)
  return c.json(out({ product }), 200)
})
