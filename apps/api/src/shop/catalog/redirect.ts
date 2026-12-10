import { contract } from "@openmers/contract"
import { lookupRedirect } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.redirect
const out = shopOutput(shape)

/** `GET /api/catalog/redirect`: a storefront path's redirect target, or 404. Read session only. */
export const redirectRoute = new Hono<RpcEnv>().get("/redirect", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const ctx = { ...context.ctx, platform: readOnlyPlatform(context.platform) }
  const found = await lookupRedirect(ctx, c.req.valid("query").path)
  if (!found) throw new ORPCError("NOT_FOUND", { message: "yönlendirme bulunamadı" })
  return c.json(out(found), 200)
})
