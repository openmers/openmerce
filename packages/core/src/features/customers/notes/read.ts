import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { customerChannelScope } from "../admin/scope"
import { CustomerNoteError, type CustomerNoteView } from "./types"

/** Row shape used internally; `updatedAt` is the edited timestamp (there is no separate column). */
export type NoteRow = {
  id: number
  body: string
  pinned: boolean
  authorId: number
  authorName: string
  createdAt: number
  updatedAt: number
}

const COLUMNS = sql`n."id", n."body", n."pinned", n."author_id", n."created_at", n."updated_at",
  COALESCE(au."name", 'Admin') AS "author_name"`

const FROM = sql`FROM "customer_notes" n
  JOIN "customers" ON "customers"."id" = n."customer_id"
  LEFT JOIN "admin_users" au ON au."id" = n."author_id"`

function toRow(row: Record<string, unknown>): NoteRow {
  return {
    id: Number(row.id),
    body: String(row.body),
    pinned: Number(row.pinned) === 1,
    authorId: Number(row.author_id),
    authorName: String(row.author_name),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

/** `editedAt` only when the body was rewritten; pinning keeps `updated_at` unchanged. */
export function toNoteView(row: NoteRow): CustomerNoteView {
  return {
    id: row.id,
    body: row.body,
    pinned: row.pinned,
    authorId: row.authorId,
    authorName: row.authorName,
    createdAt: row.createdAt,
    editedAt: row.updatedAt === row.createdAt ? null : row.updatedAt,
  }
}

export type ListCustomerNotesInput = {
  customerPublicId: string
  channelId: number
}

/** Notes of one customer: pinned first, then newest. Unknown/out-of-channel is `NOT_FOUND`. */
export async function listCustomerNotes(
  platform: Pick<Platform, "batch">,
  input: ListCustomerNotesInput,
): Promise<CustomerNoteView[]> {
  const where = customerChannelScope(input)
  const [customerRows = [], rows = []] = await platform.batch([
    sqlStatement(sql`SELECT 1 FROM "customers" WHERE ${where}`),
    sqlStatement(sql`SELECT ${COLUMNS} ${FROM}
      WHERE ${where}
      ORDER BY n."pinned" DESC, n."created_at" DESC, n."id" DESC`),
  ])
  if (!customerRows[0]) throw new CustomerNoteError("NOT_FOUND", "customer not found")
  return rows.map((row) => toNoteView(toRow(row)))
}

/** The note just inserted, matched by its exact author/body/timestamp (there is no numeric unique). */
export async function loadAddedNote(
  platform: Pick<Platform, "batch">,
  input: { customerId: number; authorId: number; body: string; createdAt: number },
): Promise<NoteRow | null> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT ${COLUMNS} ${FROM}
      WHERE n."customer_id" = ${input.customerId} AND n."author_id" = ${input.authorId}
        AND n."created_at" = ${input.createdAt} AND n."body" = ${input.body}
      ORDER BY n."id" DESC LIMIT 1`),
  ])
  const row = rows[0]
  return row ? toRow(row) : null
}

/** One note scoped to its customer. */
export async function loadNote(
  platform: Pick<Platform, "batch">,
  customerId: number,
  noteId: number,
): Promise<NoteRow | null> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT ${COLUMNS} ${FROM}
      WHERE n."id" = ${noteId} AND n."customer_id" = ${customerId}`),
  ])
  const row = rows[0]
  return row ? toRow(row) : null
}
