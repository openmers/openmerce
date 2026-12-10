import { contract } from "@openmers/contract"
import { listFiltered } from "@openmers/core"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"
import { readOnlyPlatform } from "./readOnlyPlatform"

const shape = contract.shop.catalog.list
const out = shopOutput(shape)

/** `GET /api/catalog/list`: collection page and filtered list from the read model (read session). */
export const listRoute = new Hono<RpcEnv>().get("/list", shopQuery(shape), async (c) => {
  const context = c.var.rpc
  const page = await listFiltered(
    { ...context.ctx, platform: readOnlyPlatform(context.platform) },
    c.req.valid("query"),
  )
  for (const item of page.items) context.cacheParams.products.push(item.product)
  return c.json(out(page), 200)
})
