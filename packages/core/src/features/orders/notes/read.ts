import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import type { CompiledScope } from "../../auth"
import { orderScope } from "./scope"
import { OrderNoteError, type OrderNoteView, type OrderNoteVisibility } from "./types"

/** Row shape used internally; `deletedAt` lets write paths tell "missing" from "soft-deleted". */
export type NoteRow = {
  id: number
  body: string
  visibility: OrderNoteVisibility
  pinned: boolean
  authorId: number
  authorName: string
  createdAt: number
  editedAt: number | null
  deletedAt: number | null
}

const COLUMNS = sql`n."id", n."body", n."visibility", n."pinned", n."author_id", n."author_name",
  n."created_at", n."edited_at", n."deleted_at"`

function toRow(row: Record<string, unknown>): NoteRow {
  return {
    id: Number(row.id),
    body: String(row.body),
    visibility: String(row.visibility) === "customer" ? "customer" : "internal",
    pinned: Number(row.pinned) === 1,
    authorId: Number(row.author_id),
    authorName: String(row.author_name),
    createdAt: Number(row.created_at),
    editedAt: row.edited_at == null ? null : Number(row.edited_at),
    deletedAt: row.deleted_at == null ? null : Number(row.deleted_at),
  }
}

export function toNoteView(row: NoteRow): OrderNoteView {
  return {
    id: row.id,
    body: row.body,
    visibility: row.visibility,
    pinned: row.pinned,
    authorId: row.authorId,
    authorName: row.authorName,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
  }
}

export type ListOrderNotesInput = {
  orderPublicId: string
  channelId: number
  /** Admin record-level policy; absent means unrestricted. */
  scope?: CompiledScope
}

/** Notes of one order: not deleted, pinned first, then newest first. Unknown order is `NOT_FOUND`. */
export async function listOrderNotes(
  platform: Pick<Platform, "batch">,
  input: ListOrderNotesInput,
): Promise<OrderNoteView[]> {
  const where = orderScope(input)
  const [orderRows = [], rows = []] = await platform.batch([
    sqlStatement(sql`SELECT 1 FROM "orders" WHERE ${where ?? sql`1 = 1`}`),
    sqlStatement(sql`SELECT ${COLUMNS} FROM "order_notes" n
      JOIN "orders" ON "orders"."id" = n."order_id"
      WHERE ${where ?? sql`1 = 1`} AND n."deleted_at" IS NULL
      ORDER BY n."pinned" DESC, n."created_at" DESC, n."id" DESC`),
  ])
  if (!orderRows[0]) throw new OrderNoteError("NOT_FOUND", "order not found")
  return rows.map((row) => toNoteView(toRow(row)))
}

/** The note just inserted, matched by its exact author/body/timestamp (there is no public id). */
export async function loadAddedNote(
  platform: Pick<Platform, "batch">,
  input: { orderId: number; authorId: number; body: string; createdAt: number },
): Promise<NoteRow | null> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT ${COLUMNS} FROM "order_notes" n
      WHERE n."order_id" = ${input.orderId} AND n."author_id" = ${input.authorId}
        AND n."created_at" = ${input.createdAt} AND n."body" = ${input.body}
      ORDER BY n."id" DESC LIMIT 1`),
  ])
  const row = rows[0]
  return row ? toRow(row) : null
}

/** One note scoped to its order, including soft-deleted rows. */
export async function loadNote(
  platform: Pick<Platform, "batch">,
  orderId: number,
  noteId: number,
): Promise<NoteRow | null> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT ${COLUMNS} FROM "order_notes" n
      WHERE n."id" = ${noteId} AND n."order_id" = ${orderId}`),
  ])
  const row = rows[0]
  return row ? toRow(row) : null
}
