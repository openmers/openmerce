import {
  addCustomerNote,
  CUSTOMER_NOTE_EDIT_WINDOW_MS,
  type CustomerNoteView,
  deleteCustomerNote,
  editCustomerNote,
  listCustomerNotes,
  pinCustomerNote,
} from "@openmers/core"
import { base } from "../../orpc/base"
import { adminCtx } from "../commerceCtx"

/** Contract shape: `editable` is resolved here so the panel never guesses the author/window. */
function view(note: CustomerNoteView, adminId: number | undefined, now: number) {
  return {
    ...note,
    editable:
      adminId !== undefined &&
      note.authorId === adminId &&
      note.createdAt > now - CUSTOMER_NOTE_EDIT_WINDOW_MS,
  }
}

const list = base.admin.customers.notes.list.handler(async ({ input, context }) => {
  const notes = await listCustomerNotes(context.platform, {
    customerPublicId: input.customerId,
    channelId: context.ctx.channel.id,
  })
  return { items: notes.map((note) => view(note, context.admin?.id, context.now)) }
})

const add = base.admin.customers.notes.add.handler(async ({ input, context }) => {
  const { ctx } = await adminCtx(context)
  const note = await addCustomerNote(ctx, {
    customerPublicId: input.customerId,
    body: input.body,
  })
  return { note: view(note, context.admin?.id, context.now) }
})

const update = base.admin.customers.notes.update.handler(async ({ input, context }) => {
  const { ctx } = await adminCtx(context)
  const note = await editCustomerNote(ctx, {
    customerPublicId: input.customerId,
    noteId: input.id,
    body: input.body,
  })
  return { note: view(note, context.admin?.id, context.now) }
})

const remove = base.admin.customers.notes.delete.handler(async ({ input, context }) => {
  const { ctx } = await adminCtx(context)
  await deleteCustomerNote(ctx, {
    customerPublicId: input.customerId,
    noteId: input.id,
  })
  return { ok: true as const }
})

const pin = base.admin.customers.notes.pin.handler(async ({ input, context }) => {
  const { ctx } = await adminCtx(context)
  const note = await pinCustomerNote(ctx, {
    customerPublicId: input.customerId,
    noteId: input.id,
  })
  return { note: view(note, context.admin?.id, context.now) }
})

/** Admin customer notes: same shape as `contract.admin.customers.notes`. */
export const notesRouter = { list, add, update, delete: remove, pin }
