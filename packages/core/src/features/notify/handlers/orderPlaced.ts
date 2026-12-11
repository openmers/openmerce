// `order.placed` consumer (15-bildirimler §6): load the order, take the notification snapshot, then
// enqueue one `notify` row per recipient and channel. An order whose manual payment is still due
// sends `payment_pending` instead of `order_placed`, so the customer reads one consistent e-mail.
// No e-mail on the order means there is nobody to notify, so the job succeeds without writing.
import { orderLines } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { buildOrderPlacedData, buildPaymentPendingData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

export { NOTIFY_SEND_TOPIC, notificationPublicId } from "./shared"

export const orderPlacedHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  const p = ctx.platform
  const loaded = await loadOrderRecipient(p, orderPublicId)
  if (!loaded) return
  const { order, customer, email } = loaded

  const lang = toNotificationLang(order.lang)
  const name = customerName(customer)
  // An unpaid manual order (e.g. cash on delivery) is not a plain confirmation yet.
  const pendingPayment = order.paymentStatus === "awaiting"
  const type = pendingPayment ? "payment_pending" : "order_placed"
  // A guest has no account page; delivery turns the order id into a tokenized link at send time.
  const guestOrder = customer.userId === null ? { order: orderPublicId } : {}

  let data: unknown
  if (pendingPayment) {
    data = {
      ...buildPaymentPendingData(
        {
          number: order.number,
          customerName: name,
          currency: order.currency,
          amountDue: order.totalGross,
        },
        lang,
      ),
      ...guestOrder,
    }
  } else {
    const lines = await p.db
      .select({
        name: orderLines.name,
        quantity: orderLines.quantity,
        unitPriceGross: orderLines.unitPriceGross,
        personalization: orderLines.personalization,
      })
      .from(orderLines)
      .where(eq(orderLines.orderId, order.id))
    data = {
      ...buildOrderPlacedData(
        {
          number: order.number,
          currency: order.currency,
          subtotalNet: order.subtotalNet,
          shippingTotal: order.shippingTotal,
          totalGross: order.totalGross,
          customerName: name,
          lines,
        },
        lang,
      ),
      ...guestOrder,
    }
  }

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type,
    salesChannelId: order.channelId,
    lang,
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
