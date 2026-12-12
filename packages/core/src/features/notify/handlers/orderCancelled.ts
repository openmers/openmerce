// `order.cancelled` consumer (15-bildirimler §6, 07-siparis §5): the order was cancelled before it
// shipped. The payment status decides whether the text mentions a refund; a missing recipient,
// order or e-mail succeeds silently.
import type { JobHandler } from "../../../jobs/types"
import { buildOrderCancelledData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

export const orderCancelledHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  const p = ctx.platform

  const loaded = await loadOrderRecipient(p, orderPublicId)
  if (!loaded) return
  const { order, customer, email } = loaded

  const lang = toNotificationLang(order.lang)
  const data = buildOrderCancelledData({
    number: order.number,
    customerName: customerName(customer),
    paymentStatus: order.paymentStatus,
  })

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "order_cancelled",
    salesChannelId: order.channelId,
    lang,
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
