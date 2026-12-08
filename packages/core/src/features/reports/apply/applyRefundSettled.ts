import type { JobHandler } from "../../../jobs/types"
import { applyReportEvent } from "../apply/applyReportEvent"
import { refundProducts, refundSales } from "../delta/deltas"
import { loadOrderReport, loadRefundReport } from "../queries/loadReportRows"
import { channelDay } from "../time/channelDay"

/**
 * `refund.settled`: add the refund on the refund's `created_at` day (channel time zone) to the
 * refund columns only. A non-settled, zero or reversal refund is consumed with no deltas.
 */
export const applyRefundSettled: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  const refundPublicId = job.payload.refund
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  if (typeof refundPublicId !== "string" || refundPublicId.length === 0) return

  const order = await loadOrderReport(ctx.platform, orderPublicId)
  if (!order) return
  const refund = await loadRefundReport(ctx.platform, refundPublicId)
  if (!refund || refund.orderId !== order.id) return

  if (refund.state !== "settled" || refund.amount <= 0 || refund.reversesRefundId !== null) {
    await applyReportEvent(ctx, job.publicId, [], [])
    return
  }

  const day = channelDay(refund.createdAt, order.timezone)
  await applyReportEvent(
    ctx,
    job.publicId,
    [refundSales(day, order.channelId, refund.currency, refund.amount)],
    refundProducts(
      day,
      order.channelId,
      refund.currency,
      refund.returned.flatMap((item) => {
        const line = order.lines.find((l) => l.id === item.order_line_id)
        return line ? [{ variantId: line.variantId, quantity: item.quantity }] : []
      }),
    ),
  )
}
