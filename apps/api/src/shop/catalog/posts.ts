import { contract } from "@openmers/contract"
import { listShopPosts } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.posts
const out = shopOutput(shape)

/** `GET /api/catalog/posts`: newest published posts, optionally filtered by tag slug. */
export const postsRoute = new Hono<RpcEnv>().get("/posts", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  return c.json(out(await listShopPosts(ctx, c.req.valid("query"))), 200)
})
