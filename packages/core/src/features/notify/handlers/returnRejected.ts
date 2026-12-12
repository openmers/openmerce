// `return.rejected` consumer (15-bildirimler §6, 10-kargo §3): the merchant declined a return through
// `rejectReturn`. A missing recipient or record succeeds silently. The merchant's optional
// `returns.rejection_reason` (not `returns.reason`, which is the customer's) fills the reason block.
import type { JobHandler } from "../../../jobs/types"
import { buildReturnRejectedData, toNotificationLang } from "../types"
import { loadReturnLines } from "./returnLines"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

export const returnRejectedHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  const returnPublicId = job.payload.return
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  if (typeof returnPublicId !== "string" || returnPublicId.length === 0) return
  const p = ctx.platform

  const loaded = await loadOrderRecipient(p, orderPublicId)
  if (!loaded) return
  const { order, customer, email } = loaded

  const ret = await loadReturnLines(p, order.id, returnPublicId)
  if (!ret) return

  const data = buildReturnRejectedData({
    number: order.number,
    customerName: customerName(customer),
    lines: ret.lines,
    rejectionReason: ret.rejectionReason,
  })

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "return_rejected",
    salesChannelId: order.channelId,
    lang: toNotificationLang(order.lang),
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
