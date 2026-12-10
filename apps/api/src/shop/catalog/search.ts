import { contract } from "@openmers/contract"
import { search } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.search
const out = shopOutput(shape)

/** `GET /api/catalog/search`: FTS5 prefix search on folded text (read session). */
export const searchRoute = new Hono<RpcEnv>().get("/search", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const page = await search(ctx, c.req.valid("query"))
  for (const item of page.items) context.cacheParams.products.push(item.product)
  return c.json(out(page), 200)
})
