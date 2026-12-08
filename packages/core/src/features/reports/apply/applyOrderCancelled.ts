import type { JobHandler } from "../../../jobs/types"
import { applyReportEvent } from "../apply/applyReportEvent"
import { cancelledProducts, cancelledSales } from "../delta/deltas"
import { loadOrderReport } from "../queries/loadReportRows"
import { channelDay } from "../time/channelDay"

/**
 * `order.cancelled`: reverse the whole sale on the order's **placed** day, so the sale and its
 * reversal stay in one day row. The reversal is booked exactly once here; refunds only touch the
 * refund columns, so a cancel that also refunds is not subtracted twice.
 */
export const applyOrderCancelled: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  const order = await loadOrderReport(ctx.platform, orderPublicId)
  if (order?.state !== "cancelled") return
  const day = channelDay(order.placedAt, order.timezone)
  await applyReportEvent(
    ctx,
    job.publicId,
    [cancelledSales(day, order.channelId, order.currency, order.totals)],
    cancelledProducts(day, order.channelId, order.currency, order.lines),
  )
}
