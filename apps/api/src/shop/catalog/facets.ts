import { contract } from "@openmers/contract"
import { facetCounts } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.facets
const out = shopOutput(shape)

/** `GET /api/catalog/facets`: product count per public facet value (read session). */
export const facetsRoute = new Hono<RpcEnv>().get("/facets", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  return c.json(out({ items: await facetCounts(ctx, c.req.valid("query")) }), 200)
})
