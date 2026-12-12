import { orders } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../../platform"
import { type CompiledScope, withScope } from "../../../auth"
import { type ReturnCtx, ReturnError, type ReturnKind, type ReturnState } from "../types"

export type ReturnSummary = {
  publicId: string
  orderPublicId: string
  orderNumber: string
  state: ReturnState
  kind: ReturnKind
  createdAt: number
  noticeAt: number | null
  rejectionReason: string | null
}

export type ListReturnsInput = {
  orderPublicId?: string
  state?: ReturnState
  cursor?: string
  limit?: number
  /** Admin record-level policy on orders; absent means a system query without a policy. */
  scope?: CompiledScope
}

export const RETURN_PAGE_MAX = 100

type Cursor = [createdAt: number, id: number]

function encode(c: Cursor): string {
  return btoa(JSON.stringify(c)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

function decode(value: string): Cursor {
  try {
    const parsed: unknown = JSON.parse(atob(value.replaceAll("-", "+").replaceAll("_", "/")))
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      parsed.every((n) => Number.isSafeInteger(n))
    ) {
      return parsed as Cursor
    }
  } catch {}
  throw new ReturnError("INVALID_INPUT", "invalid cursor")
}

/** Channel-scoped returns, newest first, keyset on `(created_at, id)`. */
export function listReturnsQuery(
  ctx: Pick<ReturnCtx, "channelId">,
  input: ListReturnsInput,
): AtomicStatement {
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? 50)), RETURN_PAGE_MAX)
  const where = [sql`o."channel_id" = ${ctx.channelId}`]
  if (input.orderPublicId) where.push(sql`o."public_id" = ${input.orderPublicId}`)
  if (input.state) where.push(sql`r."state" = ${input.state}`)
  if (input.scope) {
    // A subquery: the compiled policy names "orders", not the `o` alias below.
    const scoped = withScope(input.scope, { table: orders })
    if (scoped.where) {
      where.push(sql`r."order_id" IN (SELECT "id" FROM "orders" WHERE ${scoped.where})`)
    }
  }
  if (input.cursor) {
    const [at, id] = decode(input.cursor)
    where.push(sql`(r."created_at" < ${at} OR (r."created_at" = ${at} AND r."id" < ${id}))`)
  }
  return sqlStatement(sql`SELECT r."id", r."public_id", r."state", r."kind", r."created_at",
      r."notice_at", r."rejection_reason", o."public_id" AS "order_public_id",
      o."number" AS "order_number"
    FROM "returns" r JOIN "orders" o ON o."id" = r."order_id"
    WHERE ${sql.join(where, sql` AND `)}
    ORDER BY r."created_at" DESC, r."id" DESC LIMIT ${limit + 1}`)
}

export async function listReturns(
  ctx: Pick<ReturnCtx, "platform" | "channelId">,
  input: ListReturnsInput,
): Promise<{ items: ReturnSummary[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? 50)), RETURN_PAGE_MAX)
  const [rows = []] = await ctx.platform.batch([listReturnsQuery(ctx, input)])
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    items: page.map((row) => ({
      publicId: String(row.public_id),
      orderPublicId: String(row.order_public_id),
      orderNumber: String(row.order_number),
      state: String(row.state) as ReturnState,
      kind: String(row.kind) as ReturnKind,
      createdAt: Number(row.created_at),
      noticeAt: row.notice_at == null ? null : Number(row.notice_at),
      rejectionReason: row.rejection_reason == null ? null : String(row.rejection_reason),
    })),
    nextCursor:
      rows.length > limit && last ? encode([Number(last.created_at), Number(last.id)]) : null,
  }
}
