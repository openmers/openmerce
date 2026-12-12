import { contract, RpcError } from "@openmers/contract"
import {
  addOrderNote,
  applyAmendment,
  buildAmendment,
  cancelOrder,
  deleteOrderNote,
  editOrderNote,
  evaluateAmendment,
  getOrder,
  listMethodMismatches,
  listOrderEntitlements,
  listOrderNotes,
  listOrderSteps,
  listOrders,
  loadAmendmentFacts,
  loadAmendmentInput,
  NOTE_EDIT_WINDOW_MS,
  type OrderNoteView,
  pinOrderNote,
  transitionOrder,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { orderSummary, orderView } from "../../shop/orders/view"
import { adminScope } from "../accessScope"
import { adminCtx } from "../commerceCtx"
import { assertOrderAccess } from "../orderAccess"

const list = fromContract(contract.admin.orders.list)
const get = fromContract(contract.admin.orders.get)
const amendPreview = fromContract(contract.admin.orders.amendPreview)
const amend = fromContract(contract.admin.orders.amend)
const transition = fromContract(contract.admin.orders.transition)
const steps = fromContract(contract.admin.orders.steps)
const cancel = fromContract(contract.admin.orders.cancel)
const notesList = fromContract(contract.admin.orders.notes.list)
const notesAdd = fromContract(contract.admin.orders.notes.add)
const notesEdit = fromContract(contract.admin.orders.notes.edit)
const notesDelete = fromContract(contract.admin.orders.notes.delete)
const notesPin = fromContract(contract.admin.orders.notes.pin)
const entitlementsList = fromContract(contract.admin.orders.entitlements.list)

/** Contract shape: `editable` is resolved here so the panel never guesses the author/window. */
function noteView(note: OrderNoteView, adminId: number | undefined, now: number) {
  return {
    ...note,
    editable:
      adminId !== undefined &&
      note.authorId === adminId &&
      note.createdAt > now - NOTE_EDIT_WINDOW_MS,
  }
}

/** Admin orders (`/rpc/admin/orders/*`) and their internal notes, channel-scoped like the shop. */
export const ordersRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) => {
    const context = c.var.rpc
    const page = await listOrders(context.platform, {
      channelId: context.ctx.channel.id,
      ...c.req.valid("json"),
      searchEmail: context.ctx.actor.permissions.has("customers:read_pii"),
      scope: await adminScope(context, "orders"),
    })
    return c.json({ items: page.items.map(orderSummary), nextCursor: page.nextCursor }, 200)
  })
  .post("/get", get.guard, get.input, async (c) => {
    const context = c.var.rpc
    const order = await getOrder(context.platform, {
      orderPublicId: c.req.valid("json").id,
      channelId: context.ctx.channel.id,
      scope: await adminScope(context, "orders"),
    })
    if (!order) throw new RpcError("NOT_FOUND")
    const paymentWarnings = await listMethodMismatches(context.platform, {
      channelId: context.ctx.channel.id,
      orderPublicId: order.publicId,
    })
    return c.json({ order: await orderView(context, order), paymentWarnings }, 200)
  })
  .post("/amendPreview", amendPreview.guard, amendPreview.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.id)
    const loaded = await loadAmendmentInput(context.platform, {
      orderPublicId: input.id,
      channelId: context.ctx.channel.id,
      now: context.now,
      edits: input.edits,
      scope: await adminScope(context, "orders"),
    })
    if (!loaded) throw new RpcError("NOT_FOUND")
    const preview = buildAmendment(loaded)
    // The same refusal rules apply uses, evaluated read-only; line blockers already stop apply.
    if (preview.blockers.length === 0) {
      const facts = await loadAmendmentFacts(context.platform, {
        orderPublicId: input.id,
        channelId: context.ctx.channel.id,
        requestId: context.requestId,
        addIds: input.edits.flatMap((edit) => (edit.kind === "add" ? [edit.variantId] : [])),
      })
      if (facts) preview.blockers.push(...evaluateAmendment(facts, preview).blockers)
    }
    return c.json(preview, 200)
  })
  .post("/amend", amend.guard, amend.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.id)
    const { ctx } = await adminCtx(context)
    const result = await applyAmendment(ctx, {
      orderPublicId: input.id,
      expectedVersion: input.expectedVersion,
      edits: input.edits,
      scope: await adminScope(context, "orders"),
    })
    return c.json(result, 200)
  })
  .post("/steps", steps.guard, steps.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.id)
    const items = await listOrderSteps(context.platform, {
      orderPublicId: input.id,
      channelId: context.ctx.channel.id,
      scope: await adminScope(context, "orders"),
    })
    return c.json({ items }, 200)
  })
  .post("/transition", transition.guard, transition.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.id)
    const { ctx } = await adminCtx(context)
    const moved = await transitionOrder(ctx, { orderPublicId: input.id, to: input.to })
    if (!moved) throw new RpcError("CONFLICT", { message: "order state changed" })
    return c.json({ ok: true as const }, 200)
  })
  .post("/cancel", cancel.guard, cancel.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.id)
    const { ctx, methodOf } = await adminCtx(context)
    const r = await cancelOrder(ctx, {
      orderPublicId: input.id,
      reason: input.reason,
      methodOf,
    })
    if (!r.cancelled) throw new RpcError("CONFLICT", { message: "order state changed" })
    return c.json(
      {
        ok: true as const,
        refunds: r.refunds.map((f) => ({ id: f.refundPublicId, state: f.state })),
        failedRefunds: r.failedRefunds.map((f) => ({
          paymentId: f.paymentPublicId,
          error: f.error,
        })),
      },
      200,
    )
  })
  .post("/notes/list", notesList.guard, notesList.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.orderId)
    const notes = await listOrderNotes(context.platform, {
      orderPublicId: input.orderId,
      channelId: context.ctx.channel.id,
      scope: await adminScope(context, "orders"),
    })
    return c.json(
      { items: notes.map((note) => noteView(note, context.admin?.id, context.now)) },
      200,
    )
  })
  .post("/notes/add", notesAdd.guard, notesAdd.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.orderId)
    const { ctx } = await adminCtx(context)
    const note = await addOrderNote(ctx, {
      orderPublicId: input.orderId,
      body: input.body,
      scope: await adminScope(context, "orders"),
    })
    return c.json({ note: noteView(note, context.admin?.id, context.now) }, 200)
  })
  .post("/notes/edit", notesEdit.guard, notesEdit.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.orderId)
    const { ctx } = await adminCtx(context)
    const note = await editOrderNote(ctx, {
      orderPublicId: input.orderId,
      noteId: input.id,
      body: input.body,
      scope: await adminScope(context, "orders"),
    })
    return c.json({ note: noteView(note, context.admin?.id, context.now) }, 200)
  })
  .post("/notes/delete", notesDelete.guard, notesDelete.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.orderId)
    const { ctx } = await adminCtx(context)
    await deleteOrderNote(ctx, {
      orderPublicId: input.orderId,
      noteId: input.id,
      scope: await adminScope(context, "orders"),
    })
    return c.json({ ok: true as const }, 200)
  })
  .post("/notes/pin", notesPin.guard, notesPin.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.orderId)
    const { ctx } = await adminCtx(context)
    const note = await pinOrderNote(ctx, {
      orderPublicId: input.orderId,
      noteId: input.id,
      scope: await adminScope(context, "orders"),
    })
    return c.json({ note: noteView(note, context.admin?.id, context.now) }, 200)
  })
  .post("/entitlements/list", entitlementsList.guard, entitlementsList.input, async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    await assertOrderAccess(context, input.orderId)
    const items = await listOrderEntitlements(
      { platform: context.platform, now: context.now },
      { orderPublicId: input.orderId, channelId: context.ctx.channel.id },
    )
    return c.json({ items }, 200)
  })
