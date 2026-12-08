import { channels, orderLines, orders, refunds, returns } from "@openmers/db"
import { and, eq, lt } from "drizzle-orm"
import type { Platform } from "../../../platform"
import type { OrderTotals, ReportLine } from "../delta/deltas"

/** The order fields a report delta needs, plus the channel's IANA zone and the snapshot lines. */
export type ReportOrder = {
  id: number
  channelId: number
  currency: string
  state: string
  placedAt: number
  timezone: string
  totals: OrderTotals
  lines: ReportLine[]
}

export async function loadOrderReport(
  p: Pick<Platform, "db">,
  orderPublicId: string,
): Promise<ReportOrder | null> {
  const [order] = await p.db
    .select({
      id: orders.id,
      channelId: orders.channelId,
      currency: orders.currency,
      state: orders.state,
      placedAt: orders.placedAt,
      timezone: channels.timezone,
      gross: orders.totalGross,
      discount: orders.discountTotal,
      net: orders.subtotalNet,
      tax: orders.taxTotal,
      shipping: orders.shippingTotal,
    })
    .from(orders)
    .innerJoin(channels, eq(channels.id, orders.channelId))
    .where(eq(orders.publicId, orderPublicId))
    .limit(1)
  if (!order) return null

  const lines = await p.db
    .select({
      id: orderLines.id,
      variantId: orderLines.variantId,
      quantity: orderLines.quantity,
      unitPriceNet: orderLines.unitPriceNet,
    })
    .from(orderLines)
    .where(eq(orderLines.orderId, order.id))

  return {
    id: order.id,
    channelId: order.channelId,
    currency: order.currency,
    state: order.state,
    placedAt: order.placedAt,
    timezone: order.timezone,
    totals: {
      gross: order.gross,
      discount: order.discount,
      net: order.net,
      tax: order.tax,
      shipping: order.shipping,
    },
    lines,
  }
}

export type ReportRefund = {
  orderId: number
  amount: number
  currency: string
  state: string
  createdAt: number
  reversesRefundId: number | null
  /** Lines of the return this refund pays for; empty when another refund already counted them. */
  returned: { order_line_id: number; quantity: number }[]
}

export async function loadRefundReport(
  p: Pick<Platform, "db">,
  refundPublicId: string,
): Promise<ReportRefund | null> {
  const [refund] = await p.db
    .select({
      id: refunds.id,
      returnId: refunds.returnId,
      orderId: refunds.orderId,
      amount: refunds.amount,
      currency: refunds.currency,
      state: refunds.state,
      createdAt: refunds.createdAt,
      reversesRefundId: refunds.reversesRefundId,
      returned: returns.lines,
    })
    .from(refunds)
    .leftJoin(returns, eq(returns.id, refunds.returnId))
    .where(eq(refunds.publicId, refundPublicId))
    .limit(1)
  if (!refund) return null
  const { id, returnId, returned, ...rest } = refund
  if (returnId === null) return { ...rest, returned: [] }
  // one return can be paid back by several refunds; only the first settled one counts the goods
  const [earlier] = await p.db
    .select({ id: refunds.id })
    .from(refunds)
    .where(and(eq(refunds.returnId, returnId), eq(refunds.state, "settled"), lt(refunds.id, id)))
    .limit(1)
  return { ...rest, returned: earlier ? [] : (returned ?? []) }
}
