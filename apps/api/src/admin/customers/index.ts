import { contract, RpcError } from "@openmers/contract"
import {
  adminExportCustomerData,
  anonymizeCustomer,
  clearBounce,
  getAdminCustomer,
  listAdminCustomers,
  mergeCustomers,
  previewMerge,
  setCustomerState,
  setLegalHold,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { notesRoutes } from "./notes"
import { tagsRoutes } from "./tags"
import { customerProfile, customerSummary } from "./view"

const list = fromContract(contract.admin.customers.list)
const get = fromContract(contract.admin.customers.get)
const anonymize = fromContract(contract.admin.customers.anonymize)
const clearBounceRoute = fromContract(contract.admin.customers.clearBounce)
const disable = fromContract(contract.admin.customers.disable)
const enable = fromContract(contract.admin.customers.enable)
const legalHold = fromContract(contract.admin.customers.setLegalHold)
const mergePreview = fromContract(contract.admin.customers.mergePreview)
const merge = fromContract(contract.admin.customers.merge)
const exportData = fromContract(contract.admin.customers.exportData)

/** Admin customers (`/rpc/admin/customers/*`): thin handlers over `core`, scoped to the current channel. */
export const customersRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) => {
    const page = await listAdminCustomers(c.var.rpc.platform, {
      channelId: c.var.rpc.ctx.channel.id,
      ...c.req.valid("json"),
    })
    return c.json({ items: page.items.map(customerSummary), nextCursor: page.nextCursor }, 200)
  })
  .post("/get", get.guard, get.input, async (c) => {
    const customer = await getAdminCustomer(c.var.rpc.platform, {
      customerPublicId: c.req.valid("json").id,
      channelId: c.var.rpc.ctx.channel.id,
      currency: c.var.rpc.ctx.currency,
    })
    if (!customer) throw new RpcError("NOT_FOUND")
    return c.json({ customer: customerProfile(customer) }, 200)
  })
  .post("/mergePreview", mergePreview.guard, mergePreview.input, async (c) => {
    const input = c.req.valid("json")
    return c.json(
      await previewMerge(c.var.rpc.platform, {
        keepPublicId: input.keepId,
        mergePublicId: input.mergeId,
        channelId: c.var.rpc.ctx.channel.id,
      }),
      200,
    )
  })
  .post("/merge", merge.guard, merge.input, async (c) => {
    const input = c.req.valid("json")
    const { counts } = await mergeCustomers(c.var.rpc.ctx.platform, {
      keepPublicId: input.keepId,
      mergePublicId: input.mergeId,
      channelId: c.var.rpc.ctx.channel.id,
      now: c.var.rpc.ctx.now,
      requestId: c.var.rpc.ctx.requestId,
      actor: c.var.rpc.ctx.actor,
    })
    return c.json({ ok: true as const, counts }, 200)
  })
  .post("/anonymize", anonymize.guard, anonymize.input, async (c) => {
    const { changed } = await anonymizeCustomer(c.var.rpc.ctx.platform, {
      customerPublicId: c.req.valid("json").id,
      channelId: c.var.rpc.ctx.channel.id,
      now: c.var.rpc.ctx.now,
      requestId: c.var.rpc.ctx.requestId,
      actor: c.var.rpc.ctx.actor,
    })
    return c.json({ ok: true as const, changed }, 200)
  })
  .post("/clearBounce", clearBounceRoute.guard, clearBounceRoute.input, async (c) => {
    const { changed } = await clearBounce(c.var.rpc.ctx.platform, {
      customerPublicId: c.req.valid("json").id,
      channelId: c.var.rpc.ctx.channel.id,
      now: c.var.rpc.ctx.now,
      requestId: c.var.rpc.ctx.requestId,
      actor: c.var.rpc.ctx.actor,
    })
    return c.json({ ok: true as const, changed }, 200)
  })
  .post("/disable", disable.guard, disable.input, async (c) => {
    const { changed } = await setCustomerState(c.var.rpc.ctx.platform, {
      customerPublicId: c.req.valid("json").id,
      channelId: c.var.rpc.ctx.channel.id,
      action: "disable",
      now: c.var.rpc.ctx.now,
      requestId: c.var.rpc.ctx.requestId,
      actor: c.var.rpc.ctx.actor,
    })
    return c.json({ ok: true as const, changed }, 200)
  })
  .post("/enable", enable.guard, enable.input, async (c) => {
    const { changed } = await setCustomerState(c.var.rpc.ctx.platform, {
      customerPublicId: c.req.valid("json").id,
      channelId: c.var.rpc.ctx.channel.id,
      action: "enable",
      now: c.var.rpc.ctx.now,
      requestId: c.var.rpc.ctx.requestId,
      actor: c.var.rpc.ctx.actor,
    })
    return c.json({ ok: true as const, changed }, 200)
  })
  .post("/setLegalHold", legalHold.guard, legalHold.input, async (c) => {
    const input = c.req.valid("json")
    const { changed } = await setLegalHold(c.var.rpc.ctx.platform, {
      customerPublicId: input.id,
      channelId: c.var.rpc.ctx.channel.id,
      on: input.on,
      now: c.var.rpc.ctx.now,
      requestId: c.var.rpc.ctx.requestId,
      actor: c.var.rpc.ctx.actor,
    })
    return c.json({ ok: true as const, changed }, 200)
  })
  .post("/exportData", exportData.guard, exportData.input, async (c) => {
    const data = await adminExportCustomerData(c.var.rpc.ctx.platform, {
      customerPublicId: c.req.valid("json").id,
      channelId: c.var.rpc.ctx.channel.id,
      now: c.var.rpc.ctx.now,
      requestId: c.var.rpc.ctx.requestId,
      actor: c.var.rpc.ctx.actor,
    })
    c.header("cache-control", "no-store")
    return c.json(data, 200)
  })
  .route("/notes", notesRoutes)
  .route("/tags", tagsRoutes)
