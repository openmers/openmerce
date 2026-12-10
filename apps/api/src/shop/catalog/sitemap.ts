import { contract } from "@openmers/contract"
import { sitemap } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.sitemap
const out = shopOutput(shape)

/** `GET /api/catalog/sitemap`: one cursor page of channel-visible sitemap entries. */
export const sitemapRoute = new Hono<RpcEnv>().get("/sitemap", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  return c.json(out(await sitemap(ctx, c.req.valid("query"), context.ctx.now)), 200)
})
