import { contract } from "@openmers/contract"
import {
  getTemplate,
  listNotifications,
  renderPreview,
  resetTemplate,
  saveTemplate,
  sendTest,
  setTypeEnabled,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { ApiContext } from "../../orpc/base"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const get = fromContract(contract.admin.notifications.templates.get)
const save = fromContract(contract.admin.notifications.templates.save)
const reset = fromContract(contract.admin.notifications.templates.reset)
const preview = fromContract(contract.admin.notifications.preview)
const testSend = fromContract(contract.admin.notifications.testSend)
const update = fromContract(contract.admin.notifications.settings.update)

/** The request channel and admin actor; every handler only adds its input. */
function scope(context: ApiContext) {
  return {
    platform: context.platform,
    channelId: context.ctx.channel.id,
    now: context.now,
    actor: context.ctx.actor,
    requestId: context.ctx.requestId,
  }
}

/** Admin notifications (`/rpc/admin/notifications/*`): templates and per-type settings over `core`. */
export const notificationsRoutes = new Hono<RpcEnv>()
  .post("/list", guardOf(contract.admin.notifications.list), async (c) =>
    c.json(
      await listNotifications(
        c.var.rpc.platform,
        c.var.rpc.ctx.channel.id,
        Boolean(c.var.rpc.notify?.email),
      ),
      200,
    ),
  )
  .post("/templates/get", get.guard, get.input, async (c) => {
    const input = c.req.valid("json")
    return c.json(
      await getTemplate(c.var.rpc.platform, {
        type: input.type,
        lang: input.lang,
        channelId: c.var.rpc.ctx.channel.id,
      }),
      200,
    )
  })
  .post("/templates/save", save.guard, save.input, async (c) => {
    await saveTemplate(scope(c.var.rpc), c.req.valid("json"))
    return c.json({ ok: true as const }, 200)
  })
  .post("/templates/reset", reset.guard, reset.input, async (c) => {
    await resetTemplate(scope(c.var.rpc), c.req.valid("json"))
    return c.json({ ok: true as const }, 200)
  })
  .post("/preview", preview.guard, preview.input, async (c) => {
    const rendered = await renderPreview(c.var.rpc.platform.db, {
      ...c.req.valid("json"),
      channelId: c.var.rpc.ctx.channel.id,
    })
    return c.json({ subject: rendered.subject, html: rendered.html }, 200)
  })
  .post("/testSend", testSend.guard, testSend.input, async (c) => {
    const recipient = c.var.rpc.admin?.email
    if (!recipient) throw new ORPCError("UNAUTHENTICATED")
    return c.json(
      await sendTest(
        c.var.rpc.platform,
        { ...c.req.valid("json"), channelId: c.var.rpc.ctx.channel.id },
        { email: c.var.rpc.notify?.email, from: c.var.rpc.notify?.from, recipient },
      ),
      200,
    )
  })
  .post("/settings/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await setTypeEnabled(scope(c.var.rpc), input)
    return c.json({ enabled: input.enabled }, 200)
  })
