// `refund.settled` consumer (15-bildirimler §6, 06-payments §5): tell the customer how much came
// back. A failed, zero, reversal or mismatched refund is not a customer refund and succeeds
// silently, as does a missing recipient or record.
import { refunds } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { buildRefundSettledData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

export const refundSettledHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  const refundPublicId = job.payload.refund
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  if (typeof refundPublicId !== "string" || refundPublicId.length === 0) return
  const p = ctx.platform

  const loaded = await loadOrderRecipient(p, orderPublicId)
  if (!loaded) return
  const { order, customer, email } = loaded

  const [refund] = await p.db
    .select({
      amount: refunds.amount,
      currency: refunds.currency,
      state: refunds.state,
      reversesRefundId: refunds.reversesRefundId,
    })
    .from(refunds)
    .where(and(eq(refunds.publicId, refundPublicId), eq(refunds.orderId, order.id)))
    .limit(1)
  if (!refund) return
  if (refund.state !== "settled" || refund.amount <= 0 || refund.reversesRefundId !== null) return

  const lang = toNotificationLang(order.lang)
  const data = buildRefundSettledData(
    {
      number: order.number,
      customerName: customerName(customer),
      currency: refund.currency,
      amount: refund.amount,
    },
    lang,
  )

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "refund_settled",
    salesChannelId: order.channelId,
    lang,
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
