import { contract } from "@openmers/contract"
import { resolveCartReminderSettings, updateCartReminderSettings } from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const reminderGet = guardOf(contract.admin.carts.reminder.get)
const reminderUpdate = fromContract(contract.admin.carts.reminder.update)

/** Admin carts (`/rpc/admin/carts/*`): the per-channel abandoned-cart reminder settings. */
export const cartsRoutes = new Hono<RpcEnv>()
  .post("/reminder/get", reminderGet, async (c) =>
    c.json(await resolveCartReminderSettings(c.var.rpc.platform.db, c.var.rpc.ctx.channel.id), 200),
  )
  .post("/reminder/update", reminderUpdate.guard, reminderUpdate.input, async (c) => {
    const rpc = c.var.rpc
    const actor = rpc.ctx.actor
    const auditActor =
      actor.type === "admin" || actor.type === "app" || actor.type === "apiKey"
        ? { type: actor.type, id: actor.id }
        : { type: "system" as const }
    const ctx = { platform: rpc.platform, channelId: rpc.ctx.channel.id, now: rpc.now }
    return c.json(await updateCartReminderSettings(ctx, c.req.valid("json"), auditActor), 200)
  })
