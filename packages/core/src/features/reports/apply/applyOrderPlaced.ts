import type { JobHandler } from "../../../jobs/types"
import { applyReportEvent } from "../apply/applyReportEvent"
import { placedProducts, placedSales } from "../delta/deltas"
import { loadOrderReport } from "../queries/loadReportRows"
import { channelDay } from "../time/channelDay"

/** `order.placed`: add the sale on the order's placed day (channel time zone). */
export const applyOrderPlaced: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  const order = await loadOrderReport(ctx.platform, orderPublicId)
  if (!order) return
  const day = channelDay(order.placedAt, order.timezone)
  await applyReportEvent(
    ctx,
    job.publicId,
    [placedSales(day, order.channelId, order.currency, order.totals)],
    placedProducts(day, order.channelId, order.currency, order.lines),
  )
}
