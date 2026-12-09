import {
  addOrderNote,
  deleteOrderNote,
  editOrderNote,
  listOrderNotes,
  NOTE_EDIT_WINDOW_MS,
  type OrderNoteView,
  pinOrderNote,
} from "@openmers/core"
import { base } from "../../orpc/base"
import { adminScope } from "../accessScope"
import { adminCtx } from "../commerceCtx"
import { assertOrderAccess } from "../orderAccess"

/** Contract shape: `editable` is resolved here so the panel never guesses the author/window. */
function view(note: OrderNoteView, adminId: number | undefined, now: number) {
  return {
    ...note,
    editable:
      adminId !== undefined &&
      note.authorId === adminId &&
      note.createdAt > now - NOTE_EDIT_WINDOW_MS,
  }
}

const list = base.admin.orders.notes.list.handler(async ({ input, context }) => {
  await assertOrderAccess(context, input.orderId)
  const notes = await listOrderNotes(context.platform, {
    orderPublicId: input.orderId,
    channelId: context.ctx.channel.id,
    scope: await adminScope(context, "orders"),
  })
  return { items: notes.map((note) => view(note, context.admin?.id, context.now)) }
})

const add = base.admin.orders.notes.add.handler(async ({ input, context }) => {
  await assertOrderAccess(context, input.orderId)
  const { ctx } = await adminCtx(context)
  const note = await addOrderNote(ctx, {
    orderPublicId: input.orderId,
    body: input.body,
    scope: await adminScope(context, "orders"),
  })
  return { note: view(note, context.admin?.id, context.now) }
})

const edit = base.admin.orders.notes.edit.handler(async ({ input, context }) => {
  await assertOrderAccess(context, input.orderId)
  const { ctx } = await adminCtx(context)
  const note = await editOrderNote(ctx, {
    orderPublicId: input.orderId,
    noteId: input.id,
    body: input.body,
    scope: await adminScope(context, "orders"),
  })
  return { note: view(note, context.admin?.id, context.now) }
})

const remove = base.admin.orders.notes.delete.handler(async ({ input, context }) => {
  await assertOrderAccess(context, input.orderId)
  const { ctx } = await adminCtx(context)
  await deleteOrderNote(ctx, {
    orderPublicId: input.orderId,
    noteId: input.id,
    scope: await adminScope(context, "orders"),
  })
  return { ok: true as const }
})

const pin = base.admin.orders.notes.pin.handler(async ({ input, context }) => {
  await assertOrderAccess(context, input.orderId)
  const { ctx } = await adminCtx(context)
  const note = await pinOrderNote(ctx, {
    orderPublicId: input.orderId,
    noteId: input.id,
    scope: await adminScope(context, "orders"),
  })
  return { note: view(note, context.admin?.id, context.now) }
})

/** Admin order notes: same shape as `contract.admin.orders.notes`. */
export const notesRouter = { list, add, edit, delete: remove, pin }
