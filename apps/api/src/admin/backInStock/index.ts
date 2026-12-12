import { contract } from "@openmers/contract"
import {
  getBackInStockSettings,
  listBackInStockDemand,
  setBackInStockEnabled,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const shape = contract.admin.backInStock
const settingsGet = guardOf(shape.settings.get)
const settingsUpdate = fromContract(shape.settings.update)
const demand = fromContract(shape.subscriptions.demand)

/** Back-in-stock built-in app (`/rpc/admin/backInStock/*`): on/off flag and waiting counts. */
export const backInStockRoutes = new Hono<RpcEnv>()
  .post("/settings/get", settingsGet, async (c) =>
    c.json(await getBackInStockSettings(c.var.rpc.platform.db), 200),
  )
  .post("/settings/update", settingsUpdate.guard, settingsUpdate.input, async (c) => {
    const rpc = c.var.rpc
    const actor = rpc.ctx.actor
    const auditActor =
      actor.type === "admin" || actor.type === "app" || actor.type === "apiKey"
        ? { type: actor.type, id: actor.id }
        : { type: "system" as const }
    const enabled = c.req.valid("json").enabled
    return c.json(await setBackInStockEnabled(rpc.platform, enabled, rpc.now, auditActor), 200)
  })
  .post("/subscriptions/demand", demand.guard, demand.input, async (c) => {
    const rpc = c.var.rpc
    const { limit } = c.req.valid("json")
    const items = await listBackInStockDemand(rpc.platform, {
      channelId: rpc.ctx.channel.id,
      limit,
    })
    return c.json({ items }, 200)
  })
