import { contract } from "@openmers/contract"
import { getShopLegalPages } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.legalPages
const out = shopOutput(shape)

/** `GET /api/catalog/legal-pages`: published pages assigned to the channel's legal roles. */
export const legalPagesRoute = new Hono<RpcEnv>().get(
  "/legal-pages",
  shopQuery(shape),
  async (c) => {
    const context = c.var.rpc
    const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
    return c.json(out({ items: await getShopLegalPages(ctx) }), 200)
  },
)
