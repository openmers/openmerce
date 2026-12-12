import { channels, orders, paymentMethods, payments } from "@openmers/db"
import { and, eq, gte, inArray, lt, ne, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { dayBounds } from "../time/dayBounds"
import { validateRange } from "./range"
import type {
  PaymentMethodSales,
  PaymentMethodSalesCurrency,
  PaymentMethodSalesItem,
  ReportRangeInput,
} from "./types"

async function loadTimezone(p: Pick<Platform, "db">, channelId: number): Promise<string> {
  const [row] = await p.db
    .select({ timezone: channels.timezone })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1)
  return row?.timezone ?? "UTC"
}

/**
 * Paid revenue and order count per payment method and currency for the range. Counts settled
 * payments of non-cancelled orders placed in the range whose payment is paid or partially refunded,
 * matching the top-customers report; refunds are booked separately. Money stays integer minor units
 * and is never summed across currencies.
 */
export async function reportPaymentMethods(
  p: Pick<Platform, "db">,
  channelId: number,
  input: ReportRangeInput,
): Promise<PaymentMethodSales> {
  const range = validateRange(input)
  const timezone = await loadTimezone(p, channelId)
  const start = dayBounds(range.from, timezone)[0]
  const end = dayBounds(range.to, timezone)[1]

  const rows = await p.db
    .select({
      currency: payments.currency,
      methodCode: paymentMethods.code,
      methodName: paymentMethods.name,
      orderCount: sql<number>`count(distinct ${orders.id})`,
      total: sql<number>`coalesce(sum(${payments.amount}), 0)`,
    })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .innerJoin(paymentMethods, eq(paymentMethods.id, payments.paymentMethodId))
    .where(
      and(
        eq(orders.channelId, channelId),
        ne(orders.state, "cancelled"),
        inArray(orders.paymentStatus, ["paid", "partially_refunded"]),
        eq(payments.state, "settled"),
        gte(orders.placedAt, start),
        lt(orders.placedAt, end),
      ),
    )
    .groupBy(payments.currency, paymentMethods.id)

  const byCurrency = new Map<string, PaymentMethodSalesItem[]>()
  for (const row of rows) {
    const list = byCurrency.get(row.currency) ?? []
    list.push({
      methodCode: row.methodCode,
      methodName: row.methodName,
      orderCount: Number(row.orderCount),
      total: Number(row.total),
    })
    byCurrency.set(row.currency, list)
  }

  const currencies: PaymentMethodSalesCurrency[] = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, items]) => ({
      currency,
      items: items.sort((a, b) => b.total - a.total || a.methodCode.localeCompare(b.methodCode)),
    }))
  return { from: range.from, to: range.to, currencies }
}
