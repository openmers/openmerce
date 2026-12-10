import { contract, RpcError } from "@openmers/contract"
import { getShopPage } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.page
const out = shopOutput(shape)

/** `GET /api/catalog/page`: one published, channel-visible page model; unknown slug 404. */
export const pageRoute = new Hono<RpcEnv>().get("/page", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const page = await getShopPage(ctx, c.req.valid("query").slug)
  if (!page) throw new RpcError("NOT_FOUND", { message: "page not found" })
  return c.json(out(page), 200)
})
