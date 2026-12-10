import { contract } from "@openmers/contract"
import { getShopPost } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.post
const out = shopOutput(shape)

/** `GET /api/catalog/post`: one published, dated, channel-visible post; unknown slug 404. */
export const postRoute = new Hono<RpcEnv>().get("/post", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const post = await getShopPost(ctx, c.req.valid("query").slug)
  if (!post) throw new ORPCError("NOT_FOUND", { message: "post not found" })
  return c.json(out(post), 200)
})
