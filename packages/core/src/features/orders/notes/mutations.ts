import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Platform, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import type { CompiledScope } from "../../auth"
import { auditActorOf } from "../../customers/account/auditActor"
import { loadAddedNote, loadNote, type NoteRow, toNoteView } from "./read"
import { resolveOrderId } from "./scope"
import { NOTE_EDIT_WINDOW_MS, type OrderNoteCtx, OrderNoteError, type OrderNoteView } from "./types"

type Scope = { orderPublicId: string; scope?: CompiledScope }

function actorId(ctx: OrderNoteCtx): number {
  if (ctx.actor.id === undefined) throw new OrderNoteError("FORBIDDEN", "no acting admin")
  return ctx.actor.id
}

/** Trimmed body, 1..5000 characters as the `order_notes_body_ck` constraint requires. */
export function normalizeBody(body: string): string {
  const trimmed = body.trim()
  if (trimmed.length < 1 || trimmed.length > 5000) {
    throw new OrderNoteError("INVALID_INPUT", "note body must be 1..5000 characters")
  }
  return trimmed
}

function audit(
  ctx: OrderNoteCtx,
  action: string,
  orderPublicId: string,
  after: Record<string, unknown>,
  when?: SQL,
): AtomicStatement {
  return auditStatement(
    ctx.platform.db,
    {
      actor: auditActorOf(ctx.actor),
      action,
      entityType: "order_note",
      entityPublicId: orderPublicId,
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
  if (!row || row.deletedAt !== null) throw new OrderNoteError("NOT_FOUND", "note not found")
  return row
}

export type AddOrderNoteInput = Scope & { body: string }

/** Internal note, written with its audit row in one `atomic()`. */
export async function addOrderNote(
  ctx: OrderNoteCtx,
  input: AddOrderNoteInput,
): Promise<OrderNoteView> {
  const authorId = actorId(ctx)
  const orderId = await resolveOrderId(ctx.platform, {
    orderPublicId: input.orderPublicId,
    channelId: ctx.channelId,
    scope: input.scope,
  })
  const body = normalizeBody(input.body)
  const authorName = await authorNameOf(ctx.platform, authorId)
  await ctx.platform.atomic([
    sqlStatement(sql`INSERT INTO "order_notes"
      ("order_id", "body", "visibility", "pinned", "author_id", "author_name", "created_at")
      VALUES (${orderId}, ${body}, 'internal', 0, ${authorId}, ${authorName}, ${ctx.now})`),
    audit(ctx, "orders:note.add", input.orderPublicId, { authorId }),
  ])
  const row = await loadAddedNote(ctx.platform, {
    orderId,
    authorId,
    body,
    createdAt: ctx.now,
  })
  if (!row) throw new OrderNoteError("NOT_FOUND", "note not found")
  return toNoteView(row)
}

export type EditOrderNoteInput = Scope & { noteId: number; body: string }

/** The author alone may edit, and only while `created_at` is inside the 15-minute window. */
export async function editOrderNote(
  ctx: OrderNoteCtx,
  input: EditOrderNoteInput,
): Promise<OrderNoteView> {
  const authorId = actorId(ctx)
  const orderId = await resolveOrderId(ctx.platform, {
    orderPublicId: input.orderPublicId,
    channelId: ctx.channelId,
    scope: input.scope,
  })
  const body = normalizeBody(input.body)
  const row = requireLive(await loadNote(ctx.platform, orderId, input.noteId))
  if (row.authorId !== authorId) {
    throw new OrderNoteError("FORBIDDEN", "only the author may edit this note")
  }
  const cutoff = ctx.now - NOTE_EDIT_WINDOW_MS
  if (row.createdAt <= cutoff) {
    throw new OrderNoteError("EDIT_WINDOW_EXPIRED", "the edit window has closed")
  }
  const won = sql`EXISTS (SELECT 1 FROM "order_notes" WHERE "id" = ${row.id}
    AND "deleted_at" IS NULL AND "author_id" = ${authorId} AND "created_at" > ${cutoff})`
  await ctx.platform.atomic([
    sqlStatement(sql`UPDATE "order_notes" SET "body" = ${body}, "edited_at" = ${ctx.now}
      WHERE "id" = ${row.id} AND "deleted_at" IS NULL AND "author_id" = ${authorId}
        AND "created_at" > ${cutoff}`),
    audit(ctx, "orders:note.edit", input.orderPublicId, { noteId: row.id }, won),
  ])
  return toNoteView(requireLive(await loadNote(ctx.platform, orderId, input.noteId)))
}

export type DeleteOrderNoteInput = Scope & { noteId: number }

/** Soft delete; the row stays and drops out of the list. */
export async function deleteOrderNote(
  ctx: OrderNoteCtx,
  input: DeleteOrderNoteInput,
): Promise<void> {
  actorId(ctx)
  const orderId = await resolveOrderId(ctx.platform, {
    orderPublicId: input.orderPublicId,
    channelId: ctx.channelId,
    scope: input.scope,
  })
  const row = requireLive(await loadNote(ctx.platform, orderId, input.noteId))
  await ctx.platform.atomic([
    sqlStatement(sql`UPDATE "order_notes" SET "deleted_at" = ${ctx.now}
      WHERE "id" = ${row.id} AND "deleted_at" IS NULL`),
    audit(ctx, "orders:note.delete", input.orderPublicId, { noteId: row.id }),
  ])
}

export type PinOrderNoteInput = Scope & { noteId: number }

/** Flips `pinned`; the list sorts pinned first. */
export async function pinOrderNote(
  ctx: OrderNoteCtx,
  input: PinOrderNoteInput,
): Promise<OrderNoteView> {
  actorId(ctx)
  const orderId = await resolveOrderId(ctx.platform, {
    orderPublicId: input.orderPublicId,
    channelId: ctx.channelId,
    scope: input.scope,
  })
  const row = requireLive(await loadNote(ctx.platform, orderId, input.noteId))
  const next = !row.pinned
  await ctx.platform.atomic([
    sqlStatement(sql`UPDATE "order_notes" SET "pinned" = ${next ? 1 : 0}
      WHERE "id" = ${row.id} AND "deleted_at" IS NULL`),
    audit(ctx, "orders:note.pin", input.orderPublicId, { noteId: row.id, pinned: next }),
  ])
  return { ...toNoteView(row), pinned: next }
}
