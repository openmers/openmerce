import { contract } from "@openmers/contract"
import {
  addCustomerNote,
  CUSTOMER_NOTE_EDIT_WINDOW_MS,
  type CustomerNoteView,
  deleteCustomerNote,
  editCustomerNote,
  listCustomerNotes,
  pinCustomerNote,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { adminCtx } from "../commerceCtx"

const list = fromContract(contract.admin.customers.notes.list)
const add = fromContract(contract.admin.customers.notes.add)
const update = fromContract(contract.admin.customers.notes.update)
const remove = fromContract(contract.admin.customers.notes.delete)
const pin = fromContract(contract.admin.customers.notes.pin)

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

/** Admin customer notes (`/rpc/admin/customers/notes/*`): thin handlers over `core`. */
export const notesRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) => {
    const notes = await listCustomerNotes(c.var.rpc.platform, {
      customerPublicId: c.req.valid("json").customerId,
      channelId: c.var.rpc.ctx.channel.id,
    })
    return c.json(
      { items: notes.map((note) => view(note, c.var.rpc.admin?.id, c.var.rpc.now)) },
      200,
    )
  })
  .post("/add", add.guard, add.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = await adminCtx(c.var.rpc)
    const note = await addCustomerNote(ctx, {
      customerPublicId: input.customerId,
      body: input.body,
    })
    return c.json({ note: view(note, c.var.rpc.admin?.id, c.var.rpc.now) }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = await adminCtx(c.var.rpc)
    const note = await editCustomerNote(ctx, {
      customerPublicId: input.customerId,
      noteId: input.id,
      body: input.body,
    })
    return c.json({ note: view(note, c.var.rpc.admin?.id, c.var.rpc.now) }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = await adminCtx(c.var.rpc)
    await deleteCustomerNote(ctx, {
      customerPublicId: input.customerId,
      noteId: input.id,
    })
    return c.json({ ok: true as const }, 200)
  })
  .post("/pin", pin.guard, pin.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = await adminCtx(c.var.rpc)
    const note = await pinCustomerNote(ctx, {
      customerPublicId: input.customerId,
      noteId: input.id,
    })
    return c.json({ note: view(note, c.var.rpc.admin?.id, c.var.rpc.now) }, 200)
  })
