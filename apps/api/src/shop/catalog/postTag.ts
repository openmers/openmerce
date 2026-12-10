import { contract } from "@openmers/contract"
import { getShopPostTag } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.postTag
const out = shopOutput(shape)

/** `GET /api/catalog/post-tag`: tag heading + alternates for a tag with published posts; unknown 404. */
export const postTagRoute = new Hono<RpcEnv>().get("/post-tag", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const tag = await getShopPostTag(ctx, c.req.valid("query").slug)
  if (!tag) throw new ORPCError("NOT_FOUND", { message: "tag not found" })
  return c.json(out(tag), 200)
})
