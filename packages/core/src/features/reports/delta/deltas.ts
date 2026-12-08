/**
 * Pure deltas for the two summary tables (05-ticaret/16-raporlama.md section 3). An apply function
 * per event turns loaded rows into these; the store layer adds them with `ON CONFLICT DO UPDATE`.
 *
 * Booking day decision (needed for a later rebuild from transaction tables):
 * - `order.placed` books on the order's `placed_at` day (channel time zone).
 * - `order.cancelled` books on the order's **placed_at** day too, so the sale and its reversal are
 *   in the same day row and a rebuild can simply aggregate non-cancelled orders by `placed_at`.
 * - `refund.settled` books on the refund's `created_at` day (the day the refund settled), which a
 *   rebuild reads straight from `refunds.created_at`.
 *
 * A cancelled order is reversed **once**, by `order.cancelled`, in the sale columns. A refund only
 * adds to the refund columns (`refunded_amount`, `refund_count`, product `refunded_quantity`), so a
 * cancel that also refunds is not subtracted twice from the sale totals.
 */

export type SalesDelta = {
  day: string
  channelId: number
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

export type ProductDelta = {
  day: string
  channelId: number
  currency: string
  variantId: number
  quantity: number
  netAmount: number
  refundedQuantity: number
}

export type OrderTotals = {
  gross: number
  discount: number
  net: number
  tax: number
  shipping: number
}

export type ReportLine = {
  id: number
  variantId: number
  quantity: number
  unitPriceNet: number
}

const emptySales = (day: string, channelId: number, currency: string): SalesDelta => ({
  day,
  channelId,
  currency,
  orderCount: 0,
  gross: 0,
  discount: 0,
  net: 0,
  tax: 0,
  shipping: 0,
  refundedAmount: 0,
  refundCount: 0,
})

const sign = (value: number, direction: 1 | -1) => direction * value

export function placedSales(
  day: string,
  channelId: number,
  currency: string,
  totals: OrderTotals,
): SalesDelta {
  return {
    ...emptySales(day, channelId, currency),
    orderCount: 1,
    gross: totals.gross,
    discount: totals.discount,
    net: totals.net,
    tax: totals.tax,
    shipping: totals.shipping,
  }
}

export function cancelledSales(
  day: string,
  channelId: number,
  currency: string,
  totals: OrderTotals,
): SalesDelta {
  return {
    ...emptySales(day, channelId, currency),
    orderCount: -1,
    gross: sign(totals.gross, -1),
    discount: sign(totals.discount, -1),
    net: sign(totals.net, -1),
    tax: sign(totals.tax, -1),
    shipping: sign(totals.shipping, -1),
  }
}

export function refundSales(
  day: string,
  channelId: number,
  currency: string,
  amount: number,
): SalesDelta {
  return { ...emptySales(day, channelId, currency), refundedAmount: amount, refundCount: 1 }
}

export function placedProducts(
  day: string,
  channelId: number,
  currency: string,
  lines: readonly ReportLine[],
): ProductDelta[] {
  return lines.map((line) => ({
    day,
    channelId,
    currency,
    variantId: line.variantId,
    quantity: line.quantity,
    netAmount: line.unitPriceNet * line.quantity,
    refundedQuantity: 0,
  }))
}

export function cancelledProducts(
  day: string,
  channelId: number,
  currency: string,
  lines: readonly ReportLine[],
): ProductDelta[] {
  return lines.map((line) => ({
    day,
    channelId,
    currency,
    variantId: line.variantId,
    quantity: -line.quantity,
    netAmount: -(line.unitPriceNet * line.quantity),
    refundedQuantity: 0,
  }))
}

/** Returned quantity per variant, taken from the return's lines; money-only refunds add none. */
export function refundProducts(
  day: string,
  channelId: number,
  currency: string,
  returned: readonly { variantId: number; quantity: number }[],
): ProductDelta[] {
  return returned.map((line) => ({
    day,
    channelId,
    currency,
    variantId: line.variantId,
    quantity: 0,
    netAmount: 0,
    refundedQuantity: line.quantity,
  }))
}
