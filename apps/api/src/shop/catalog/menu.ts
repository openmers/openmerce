import { contract } from "@openmers/contract"
import { getShopMenu } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.menu
const out = shopOutput(shape)

/**
 * `GET /api/catalog/menu`: the current channel's menu with resolved storefront hrefs. A broken or
 * invisible target is dropped with its children; an unknown handle reads as an empty menu.
 */
export const menuRoute = new Hono<RpcEnv>().get("/menu", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const input = c.req.valid("query")
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const menu = await getShopMenu(ctx, input.handle, input.lang, context.ctx.now)
  if (!menu) return c.json(out({ handle: input.handle, items: [] }), 200)
  context.cacheParams.menu = menu.publicId
  return c.json(out({ handle: menu.handle, items: menu.items }), 200)
})
