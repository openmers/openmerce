// `order.placed` consumer (15-bildirimler §6): load the order, take the notification snapshot, then
// enqueue one `notify` row per recipient and channel. No e-mail on the order means there is nobody
// to notify, so the job succeeds without writing anything.
import { orderLines } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { buildOrderPlacedData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

export { NOTIFY_SEND_TOPIC, notificationPublicId } from "./shared"

export const orderPlacedHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  const p = ctx.platform
  const loaded = await loadOrderRecipient(p, orderPublicId)
  if (!loaded) return
  const { order, customer, email } = loaded

  const lines = await p.db
    .select({
      name: orderLines.name,
      quantity: orderLines.quantity,
      unitPriceGross: orderLines.unitPriceGross,
    })
    .from(orderLines)
    .where(eq(orderLines.orderId, order.id))

  const lang = toNotificationLang(order.lang)
  const data = buildOrderPlacedData(
    {
      number: order.number,
      currency: order.currency,
      subtotalNet: order.subtotalNet,
      shippingTotal: order.shippingTotal,
      totalGross: order.totalGross,
      customerName: customerName(customer),
      lines,
    },
    lang,
  )

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "order_placed",
    salesChannelId: order.channelId,
    lang,
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
