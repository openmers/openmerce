import { channels, orders, refunds } from "@openmers/db"
import { and, asc, eq, gt, gte, isNull, lt, ne } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { dayBounds } from "../time/dayBounds"
import { loadOrderRates, type OrderRates, split } from "./orderRates"
import { validateRange } from "./range"
import type { ReportRangeInput, TaxSummary, TaxSummaryCurrency, TaxSummaryRate } from "./types"

type Bucket = { salesBase: number; salesTax: number; refundBase: number; refundTax: number }
const PAGE = 500

function ensure(buckets: Map<string, Bucket>, currency: string, rateBp: number): Bucket {
  const key = `${currency} ${rateBp}`
  const row = buckets.get(key) ?? { salesBase: 0, salesTax: 0, refundBase: 0, refundTax: 0 }
  buckets.set(key, row)
  return row
}

async function loadTimezone(p: Pick<Platform, "db">, channelId: number): Promise<string> {
  const [row] = await p.db
    .select({ timezone: channels.timezone })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1)
  return row?.timezone ?? "UTC"
}

async function addSales(
  p: Pick<Platform, "db">,
  buckets: Map<string, Bucket>,
  channelId: number,
  start: number,
  end: number,
): Promise<void> {
  let after = 0
  for (;;) {
    const page = await p.db
      .select({ id: orders.id, currency: orders.currency })
      .from(orders)
      .where(
        and(
          eq(orders.channelId, channelId),
          ne(orders.state, "cancelled"),
          gte(orders.placedAt, start),
          lt(orders.placedAt, end),
          gt(orders.id, after),
        ),
      )
      .orderBy(asc(orders.id))
      .limit(PAGE)
    const rates = await loadOrderRates(
      p,
      page.map((o) => o.id),
    )
    for (const order of page) {
      for (const [rateBp, row] of rates.get(order.id) ?? []) {
        const bucket = ensure(buckets, order.currency, rateBp)
        bucket.salesBase += row.base
        bucket.salesTax += row.tax
      }
    }
    if (page.length < PAGE) return
    after = page.at(-1)?.id ?? after
  }
}

/** The stored `refundTax` per rate is exact; the rest of the amount follows the order's bases. */
function addRefund(
  buckets: Map<string, Bucket>,
  refund: { currency: string; amount: number; lines: unknown },
  rates: OrderRates,
): void {
  let taxTotal = 0
  for (const entry of Array.isArray(refund.lines) ? refund.lines : []) {
    const { rateBp, refundTax } = entry as { rateBp: number; refundTax: number }
    if (!(refundTax > 0)) continue
    ensure(buckets, refund.currency, rateBp).refundTax += refundTax
    taxTotal += refundTax
  }
  const rows = [...rates]
  const bases = split(
    refund.amount - taxTotal,
    rows.map(([, row]) => row.base),
  )
  rows.forEach(([rateBp], i) => {
    const base = bases[i] ?? 0
    if (base > 0) ensure(buckets, refund.currency, rateBp).refundBase += base
  })
  // an order with no base at all still has to account for the money
  const left = refund.amount - taxTotal - bases.reduce((a, b) => a + b, 0)
  if (left > 0) ensure(buckets, refund.currency, 0).refundBase += left
}

async function addRefunds(
  p: Pick<Platform, "db">,
  buckets: Map<string, Bucket>,
  channelId: number,
  start: number,
  end: number,
): Promise<void> {
  let after = 0
  for (;;) {
    const page = await p.db
      .select({
        id: refunds.id,
        orderId: refunds.orderId,
        currency: refunds.currency,
        amount: refunds.amount,
        lines: refunds.lines,
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(
        and(
          eq(orders.channelId, channelId),
          eq(refunds.state, "settled"),
          gt(refunds.amount, 0),
          isNull(refunds.reversesRefundId),
          gte(refunds.createdAt, start),
          lt(refunds.createdAt, end),
          gt(refunds.id, after),
        ),
      )
      .orderBy(asc(refunds.id))
      .limit(PAGE)
    const rates = await loadOrderRates(p, [...new Set(page.map((r) => r.orderId))])
    for (const refund of page) addRefund(buckets, refund, rates.get(refund.orderId) ?? new Map())
    if (page.length < PAGE) return
    after = page.at(-1)?.id ?? after
  }
}

/**
 * Accounting period report by tax rate (05-ticaret/16-raporlama.md §5): per currency, ascending
 * `rateBp`, the taxable base and tax for non-cancelled orders placed in the range and for settled
 * non-reversal refunds created in the range. Reads transaction tables; money stays integer minor
 * units and is never summed across currencies. Untaxed amounts land on `rateBp: 0`.
 */
export async function reportTaxSummary(
  p: Pick<Platform, "db">,
  channelId: number,
  input: ReportRangeInput,
): Promise<TaxSummary> {
  const range = validateRange(input)
  const timezone = await loadTimezone(p, channelId)
  const start = dayBounds(range.from, timezone)[0]
  const end = dayBounds(range.to, timezone)[1]
  const buckets = new Map<string, Bucket>()
  await addSales(p, buckets, channelId, start, end)
  await addRefunds(p, buckets, channelId, start, end)

  const byCurrency = new Map<string, TaxSummaryRate[]>()
  for (const [key, bucket] of buckets) {
    const [currency = "", rate = "0"] = key.split(" ")
    const list = byCurrency.get(currency) ?? []
    list.push({ rateBp: Number(rate), ...bucket })
    byCurrency.set(currency, list)
  }
  const currencies: TaxSummaryCurrency[] = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, rates]) => ({
      currency,
      rates: rates.sort((a, b) => a.rateBp - b.rateBp),
    }))
  return { from: range.from, to: range.to, currencies }
}
