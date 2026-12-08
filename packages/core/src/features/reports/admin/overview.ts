import { statsDailySales } from "@openmers/db"
import { and, eq, gte, lte, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { listDays, validateRange } from "./range"
import {
  emptyTotals,
  type ReportCurrencyOverview,
  type ReportOverview,
  type ReportRangeInput,
  type ReportTotals,
} from "./types"

type SalesRow = {
  day: string
  currency: string
  orderCount: number
  gross: number
  discount: number
  net: number
  tax: number
  shipping: number
  refundedAmount: number
  refundCount: number
}

async function loadRows(
  p: Pick<Platform, "db">,
  channelId: number,
  from: string,
  to: string,
): Promise<SalesRow[]> {
  return p.db
    .select({
      day: statsDailySales.day,
      currency: statsDailySales.currency,
      orderCount: sql<number>`coalesce(sum(${statsDailySales.orderCount}), 0)`,
      gross: sql<number>`coalesce(sum(${statsDailySales.gross}), 0)`,
      discount: sql<number>`coalesce(sum(${statsDailySales.discount}), 0)`,
      net: sql<number>`coalesce(sum(${statsDailySales.net}), 0)`,
      tax: sql<number>`coalesce(sum(${statsDailySales.tax}), 0)`,
      shipping: sql<number>`coalesce(sum(${statsDailySales.shipping}), 0)`,
      refundedAmount: sql<number>`coalesce(sum(${statsDailySales.refundedAmount}), 0)`,
      refundCount: sql<number>`coalesce(sum(${statsDailySales.refundCount}), 0)`,
    })
    .from(statsDailySales)
    .where(
      and(
        eq(statsDailySales.channelId, channelId),
        gte(statsDailySales.day, from),
        lte(statsDailySales.day, to),
      ),
    )
    .groupBy(statsDailySales.day, statsDailySales.currency)
}

function addTotals(into: ReportTotals, row: SalesRow): void {
  into.orderCount += Number(row.orderCount)
  into.gross += Number(row.gross)
  into.discount += Number(row.discount)
  into.net += Number(row.net)
  into.tax += Number(row.tax)
  into.shipping += Number(row.shipping)
  into.refundedAmount += Number(row.refundedAmount)
  into.refundCount += Number(row.refundCount)
}

/**
 * Daily sales summary for one channel and one calendar-day range, plus the immediately preceding
 * equal-length period. Reads `stats_daily_sales` only and keeps every currency separate.
 */
export async function reportOverview(
  p: Pick<Platform, "db">,
  channelId: number,
  input: ReportRangeInput,
): Promise<ReportOverview> {
  const range = validateRange(input)
  const [current, previous] = await Promise.all([
    loadRows(p, channelId, range.from, range.to),
    loadRows(p, channelId, range.previousFrom, range.previousTo),
  ])

  const byCurrency = new Map<string, ReportCurrencyOverview>()
  const ensure = (currency: string) => {
    const existing = byCurrency.get(currency)
    if (existing) return existing
    const created: ReportCurrencyOverview = {
      currency,
      current: emptyTotals(),
      previous: emptyTotals(),
      days: listDays(range.from, range.days).map((day) => ({
        day,
        orderCount: 0,
        gross: 0,
        refundedAmount: 0,
      })),
    }
    byCurrency.set(currency, created)
    return created
  }

  for (const row of current) {
    const entry = ensure(row.currency)
    addTotals(entry.current, row)
    const day = entry.days.find((item) => item.day === row.day)
    if (day) {
      day.orderCount += Number(row.orderCount)
      day.gross += Number(row.gross)
      day.refundedAmount += Number(row.refundedAmount)
    }
  }
  for (const row of previous) addTotals(ensure(row.currency).previous, row)

  const currencies = [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency))
  return { from: range.from, to: range.to, currencies }
}
