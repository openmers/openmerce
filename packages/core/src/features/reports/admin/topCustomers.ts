import { channels, customers, orders } from "@openmers/db"
import { and, eq, gte, inArray, lt, ne, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { dayBounds } from "../time/dayBounds"
import { validateRange } from "./range"
import {
  ReportAdminError,
  type ReportRangeInput,
  type TopCustomerItem,
  type TopCustomers,
  type TopCustomersCurrency,
} from "./types"

const MAX_LIMIT = 50

type CustomerRow = {
  currency: string
  customerPublicId: string
  displayName: string
  orderCount: number
  total: number
}

async function loadTimezone(p: Pick<Platform, "db">, channelId: number): Promise<string> {
  const [row] = await p.db
    .select({ timezone: channels.timezone })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1)
  return row?.timezone ?? "UTC"
}

/**
 * Display name from the same fields the admin customer list already shows (first/last name, falling
 * back to the e-mail); nothing else is read.
 */
async function loadRows(
  p: Pick<Platform, "db">,
  channelId: number,
  start: number,
  end: number,
): Promise<CustomerRow[]> {
  const displayName = sql<string>`coalesce(nullif(trim(coalesce(${customers.firstName}, '') ||
    ' ' || coalesce(${customers.lastName}, '')), ''), ${customers.email})`
  return p.db
    .select({
      currency: orders.currency,
      customerPublicId: customers.publicId,
      displayName,
      orderCount: sql<number>`count(*)`,
      total: sql<number>`coalesce(sum(${orders.totalGross}), 0)`,
    })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(
      and(
        eq(orders.channelId, channelId),
        ne(orders.state, "cancelled"),
        inArray(orders.paymentStatus, ["paid", "partially_refunded"]),
        gte(orders.placedAt, start),
        lt(orders.placedAt, end),
      ),
    )
    .groupBy(orders.currency, customers.id)
}

/**
 * Top customers by paid order total per currency for the range. Cancelled orders and orders whose
 * payment is fully refunded are left out; a partially refunded order keeps its paid gross, matching
 * the report summaries, which book refunds separately. Money stays integer minor units and is never
 * summed across currencies.
 */
export async function reportTopCustomers(
  p: Pick<Platform, "db">,
  channelId: number,
  input: ReportRangeInput & { limit: number },
): Promise<TopCustomers> {
  const range = validateRange(input)
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > MAX_LIMIT) {
    throw new ReportAdminError(`limit must be between 1 and ${MAX_LIMIT}`)
  }

  const timezone = await loadTimezone(p, channelId)
  const start = dayBounds(range.from, timezone)[0]
  const end = dayBounds(range.to, timezone)[1]
  const rows = await loadRows(p, channelId, start, end)

  const byCurrency = new Map<string, TopCustomerItem[]>()
  for (const row of rows) {
    const item: TopCustomerItem = {
      customerPublicId: row.customerPublicId,
      displayName: row.displayName,
      orderCount: Number(row.orderCount),
      total: Number(row.total),
    }
    const list = byCurrency.get(row.currency) ?? []
    list.push(item)
    byCurrency.set(row.currency, list)
  }

  const currencies: TopCustomersCurrency[] = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, items]) => ({
      currency,
      items: items.sort((a, b) => b.total - a.total).slice(0, input.limit),
    }))
  return { from: range.from, to: range.to, currencies }
}
