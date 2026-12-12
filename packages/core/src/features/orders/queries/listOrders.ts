import { orders } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type AtomicStatement, type Platform, sqlStatement } from "../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../auth"
import { OrderError, type OrderState } from "../types"

export type OrderSummary = {
  publicId: string
  number: string
  state: string
  paymentStatus: string
  fulfillmentStatus: string
  currency: string
  totalGross: number
  hasPersonalization: boolean
  /** Stock could not be reserved at checkout; the order holds nothing. */
  stockException: boolean
  placedAt: number
}

export type ListOrdersInput = {
  channelId: number
  /** Shop: own orders only (`orders_customer_placed_idx`); admin: whole channel. */
  customerId?: number
  state?: OrderState
  personalized?: boolean
  /** Order number prefix; also a customer e-mail substring when `searchEmail` is set. */
  q?: string
  /** Admin holds `customers:read_pii`; without it `q` never touches customer e-mails. */
  searchEmail?: boolean
  /** Placed-at range in epoch ms: `from` inclusive, `to` exclusive. */
  from?: number
  to?: number
  cursor?: string
  limit?: number
  /** Admin record-level policy; absent means an unrestricted shop/owner query. */
  scope?: CompiledScope
}

export const ORDER_PAGE_MAX = 100

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

type Cursor = [placedAt: number, id: number]

// base64url over UTF-8 with web APIs only (Workers and Node), same shape as the catalog cursor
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
  throw new OrderError("INVALID_INPUT", "invalid cursor")
}

/**
 * Newest first, keyset on `(placed_at, id)`: the customer list walks `orders_customer_placed_idx`,
 * the admin list `orders_channel_placed_idx` (no full scan, see the query plan test). State and
 * personalization filters narrow the index walk; `limit + 1` rows tell whether a next page exists.
 */
export function listOrdersQuery(input: ListOrdersInput): AtomicStatement {
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? 50)), ORDER_PAGE_MAX)
  const where = [
    input.customerId !== undefined
      ? sql`"customer_id" = ${input.customerId} AND "channel_id" = ${input.channelId}`
      : sql`"channel_id" = ${input.channelId}`,
  ]
  if (input.state) where.push(sql`"state" = ${input.state}`)
  if (input.personalized !== undefined) {
    where.push(sql`"has_personalization" = ${input.personalized ? 1 : 0}`)
  }
  if (input.from !== undefined) where.push(sql`"placed_at" >= ${input.from}`)
  if (input.to !== undefined) where.push(sql`"placed_at" < ${input.to}`)
  const term = input.q?.trim().slice(0, 100)
  if (term) {
    const escaped = escapeLike(term)
    const number = sql`"number" LIKE ${`${escaped}%`} ESCAPE '\\'`
    // Correlated per order row on the customers PK, so the channel index walk stays the driver.
    where.push(
      input.searchEmail
        ? sql`(${number} OR EXISTS (SELECT 1 FROM "customers" WHERE "customers"."id" = "orders"."customer_id"
            AND "customers"."email_normalized" LIKE ${`%${escaped.toLowerCase()}%`} ESCAPE '\\'))`
        : number,
    )
  }
  if (input.cursor) {
    const [at, id] = decode(input.cursor)
    where.push(sql`("placed_at" < ${at} OR ("placed_at" = ${at} AND "id" < ${id}))`)
  }
  const filters = sql.join(where, sql` AND `)
  const scoped = withScope(input.scope ?? allowAllScope(), { table: orders, where: filters })
  return sqlStatement(sql`SELECT "id", "public_id", "number", "state", "payment_status",
      "fulfillment_status", "currency", "total_gross", "has_personalization", "stock_exception",
      "placed_at"
    FROM "orders" WHERE ${scoped.where ?? sql`1 = 1`}
    ORDER BY "placed_at" DESC, "id" DESC LIMIT ${limit + 1}`)
}

export async function listOrders(
  p: Pick<Platform, "batch">,
  input: ListOrdersInput,
): Promise<{ items: OrderSummary[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? 50)), ORDER_PAGE_MAX)
  const [rows = []] = await p.batch([listOrdersQuery(input)])
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    items: page.map((r) => ({
      publicId: String(r.public_id),
      number: String(r.number),
      state: String(r.state),
      paymentStatus: String(r.payment_status),
      fulfillmentStatus: String(r.fulfillment_status),
      currency: String(r.currency),
      totalGross: Number(r.total_gross),
      hasPersonalization: Number(r.has_personalization) === 1,
      stockException: Number(r.stock_exception) === 1,
      placedAt: Number(r.placed_at),
    })),
    nextCursor:
      rows.length > limit && last ? encode([Number(last.placed_at), Number(last.id)]) : null,
  }
}
