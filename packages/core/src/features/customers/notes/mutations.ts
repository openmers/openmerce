import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Platform, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { newPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { auditActorOf } from "../account/auditActor"
import { loadAddedNote, loadNote, type NoteRow, toNoteView } from "./read"
import { assertWritable, resolveCustomer } from "./scope"
import {
  CUSTOMER_NOTE_EDIT_WINDOW_MS,
  type CustomerNoteCtx,
  CustomerNoteError,
  type CustomerNoteView,
} from "./types"

type Scope = { customerPublicId: string }

function actorId(ctx: CustomerNoteCtx): number {
  if (ctx.actor.id === undefined) throw new CustomerNoteError("FORBIDDEN", "no acting admin")
  return ctx.actor.id
}

/** Trimmed body, 1..5000 characters as the `customer_notes_body_ck` constraint requires. */
export function normalizeBody(body: string): string {
  const trimmed = body.trim()
  if (trimmed.length < 1 || trimmed.length > 5000) {
    throw new CustomerNoteError("INVALID_INPUT", "note body must be 1..5000 characters")
  }
  return trimmed
}

function audit(
  ctx: CustomerNoteCtx,
  action: string,
  customerPublicId: string,
  after: Record<string, unknown>,
  when?: SQL,
): AtomicStatement {
  return auditStatement(
    ctx.platform.db,
    {
      actor: auditActorOf(ctx.actor),
      action,
      entityType: "customer_note",
      entityPublicId: customerPublicId,
      channelId: ctx.channelId,
      after,
      requestId: ctx.requestId,
    },
    ctx.now,
    when,
  )
}

async function authorNameOf(platform: Pick<Platform, "batch">, id: number): Promise<string> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT "name" FROM "admin_users" WHERE "id" = ${id}`),
  ])
  const row = rows[0]
  return row ? String(row.name) : "Admin"
}

function requireLive(row: NoteRow | null): NoteRow {
  if (!row) throw new CustomerNoteError("NOT_FOUND", "note not found")
  return row
}

export type AddCustomerNoteInput = Scope & { body: string }

/** Internal note, written with its audit row in one `atomic()`. */
export async function addCustomerNote(
  ctx: CustomerNoteCtx,
  input: AddCustomerNoteInput,
): Promise<CustomerNoteView> {
  const authorId = actorId(ctx)
  const customer = await resolveCustomer(ctx.platform, {
    customerPublicId: input.customerPublicId,
    channelId: ctx.channelId,
  })
  assertWritable(customer)
  const body = normalizeBody(input.body)
  const authorName = await authorNameOf(ctx.platform, authorId)
  const publicId = newPublicId(PUBLIC_ID_PREFIXES.customer_notes)
  await ctx.platform.atomic([
    sqlStatement(sql`INSERT INTO "customer_notes"
      ("public_id", "customer_id", "author_id", "body", "pinned", "created_at", "updated_at")
      VALUES (${publicId}, ${customer.id}, ${authorId}, ${body}, 0, ${ctx.now}, ${ctx.now})`),
    audit(ctx, "customers:note.add", input.customerPublicId, { authorId, authorName }),
  ])
  const row = await loadAddedNote(ctx.platform, {
    customerId: customer.id,
    authorId,
    body,
    createdAt: ctx.now,
  })
  if (!row) throw new CustomerNoteError("NOT_FOUND", "note not found")
  return toNoteView(row)
}

export type EditCustomerNoteInput = Scope & { noteId: number; body: string }

/** The author alone may edit, and only while `created_at` is inside the 15-minute window. */
export async function editCustomerNote(
  ctx: CustomerNoteCtx,
  input: EditCustomerNoteInput,
): Promise<CustomerNoteView> {
  const authorId = actorId(ctx)
  const customer = await resolveCustomer(ctx.platform, {
    customerPublicId: input.customerPublicId,
    channelId: ctx.channelId,
  })
  assertWritable(customer)
  const body = normalizeBody(input.body)
  const row = requireLive(await loadNote(ctx.platform, customer.id, input.noteId))
  if (row.authorId !== authorId) {
    throw new CustomerNoteError("FORBIDDEN", "only the author may edit this note")
  }
  const cutoff = ctx.now - CUSTOMER_NOTE_EDIT_WINDOW_MS
  if (row.createdAt <= cutoff) {
    throw new CustomerNoteError("EDIT_WINDOW_EXPIRED", "the edit window has closed")
  }
  const won = sql`EXISTS (SELECT 1 FROM "customer_notes" WHERE "id" = ${row.id}
    AND "author_id" = ${authorId} AND "created_at" > ${cutoff})`
  await ctx.platform.atomic([
    sqlStatement(sql`UPDATE "customer_notes" SET "body" = ${body}, "updated_at" = ${ctx.now}
      WHERE "id" = ${row.id} AND "author_id" = ${authorId} AND "created_at" > ${cutoff}`),
    audit(ctx, "customers:note.edit", input.customerPublicId, { noteId: row.id }, won),
  ])
  return toNoteView(requireLive(await loadNote(ctx.platform, customer.id, input.noteId)))
}

export type DeleteCustomerNoteInput = Scope & { noteId: number }

/** Hard delete (the table has no soft-delete column); the audit row keeps the trace. */
export async function deleteCustomerNote(
  ctx: CustomerNoteCtx,
  input: DeleteCustomerNoteInput,
): Promise<void> {
  actorId(ctx)
  const customer = await resolveCustomer(ctx.platform, {
    customerPublicId: input.customerPublicId,
    channelId: ctx.channelId,
  })
  assertWritable(customer)
  const row = requireLive(await loadNote(ctx.platform, customer.id, input.noteId))
  await ctx.platform.atomic([
    sqlStatement(sql`DELETE FROM "customer_notes" WHERE "id" = ${row.id}`),
    audit(ctx, "customers:note.delete", input.customerPublicId, { noteId: row.id }),
  ])
}

export type PinCustomerNoteInput = Scope & { noteId: number }

/** Flips `pinned`; the list sorts pinned first. `updated_at` is left alone so `editedAt` stays honest. */
export async function pinCustomerNote(
  ctx: CustomerNoteCtx,
  input: PinCustomerNoteInput,
): Promise<CustomerNoteView> {
  actorId(ctx)
  const customer = await resolveCustomer(ctx.platform, {
    customerPublicId: input.customerPublicId,
    channelId: ctx.channelId,
  })
  assertWritable(customer)
  const row = requireLive(await loadNote(ctx.platform, customer.id, input.noteId))
  const next = !row.pinned
  await ctx.platform.atomic([
    sqlStatement(sql`UPDATE "customer_notes" SET "pinned" = ${next ? 1 : 0}
      WHERE "id" = ${row.id}`),
    audit(ctx, "customers:note.pin", input.customerPublicId, { noteId: row.id, pinned: next }),
  ])
  return { ...toNoteView(row), pinned: next }
}
