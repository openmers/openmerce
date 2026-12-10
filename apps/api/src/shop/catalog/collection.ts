import { contract } from "@openmers/contract"
import { getShopCollection } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.collection
const out = shopOutput(shape)

/** `GET /api/catalog/collection`: one channel-visible collection page model; unknown slug 404. */
export const collectionRoute = new Hono<RpcEnv>().get(
  "/collection",
  shopQuery(shape),
  async (c) => {
    const context = c.var.rpc
    const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
    const collection = await getShopCollection(ctx, c.req.valid("query").slug)
    if (!collection) throw new ORPCError("NOT_FOUND", { message: "koleksiyon bulunamadı" })
    return c.json(out(collection), 200)
  },
)
