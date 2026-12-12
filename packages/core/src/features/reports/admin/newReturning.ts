import { channels, orders } from "@openmers/db"
import { and, eq, gte, inArray, lt, ne, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { dayBounds } from "../time/dayBounds"
import { validateRange } from "./range"
import type { NewReturning, NewReturningCurrency, ReportRangeInput } from "./types"

async function loadTimezone(p: Pick<Platform, "db">, channelId: number): Promise<string> {
  const [row] = await p.db
    .select({ timezone: channels.timezone })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1)
  return row?.timezone ?? "UTC"
}

function emptyRow(currency: string): NewReturningCurrency {
  return {
    currency,
    newCustomers: 0,
    newOrders: 0,
    newTotal: 0,
    returningCustomers: 0,
    returningOrders: 0,
    returningTotal: 0,
  }
}

/**
 * New vs returning customers per currency for the range. A customer is new when their first
 * qualifying order in this channel (paid or partially refunded, not cancelled, the top-customers
 * filter) falls inside the range, returning when they have an earlier one. Guest checkouts are
 * customer rows keyed by unique normalized e-mail, so they need no separate bucket. Money stays
 * integer minor units and is never summed across currencies.
 */
export async function reportNewReturning(
  p: Pick<Platform, "db">,
  channelId: number,
  input: ReportRangeInput,
): Promise<NewReturning> {
  const range = validateRange(input)
  const timezone = await loadTimezone(p, channelId)
  const start = dayBounds(range.from, timezone)[0]
  const end = dayBounds(range.to, timezone)[1]

  const qualifying = and(
    eq(orders.channelId, channelId),
    ne(orders.state, "cancelled"),
    inArray(orders.paymentStatus, ["paid", "partially_refunded"]),
  )
  const first = p.db
    .select({
      customerId: orders.customerId,
      firstAt: sql<number>`min(${orders.placedAt})`.as("first_at"),
    })
    .from(orders)
    .where(qualifying)
    .groupBy(orders.customerId)
    .as("first_orders")
  const isNew = sql<number>`case when ${first.firstAt} >= ${start} then 1 else 0 end`

  const rows = await p.db
    .select({
      currency: orders.currency,
      isNew,
      customers: sql<number>`count(distinct ${orders.customerId})`,
      orderCount: sql<number>`count(*)`,
      total: sql<number>`coalesce(sum(${orders.totalGross}), 0)`,
    })
    .from(orders)
    .innerJoin(first, eq(first.customerId, orders.customerId))
    .where(and(qualifying, gte(orders.placedAt, start), lt(orders.placedAt, end)))
    .groupBy(orders.currency, isNew)

  const byCurrency = new Map<string, NewReturningCurrency>()
  for (const row of rows) {
    const item = byCurrency.get(row.currency) ?? emptyRow(row.currency)
    if (Number(row.isNew) === 1) {
      item.newCustomers = Number(row.customers)
      item.newOrders = Number(row.orderCount)
      item.newTotal = Number(row.total)
    } else {
      item.returningCustomers = Number(row.customers)
      item.returningOrders = Number(row.orderCount)
      item.returningTotal = Number(row.total)
    }
    byCurrency.set(row.currency, item)
  }

  const currencies = [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency))
  return { from: range.from, to: range.to, currencies }
}
