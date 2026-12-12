// `return.approved` consumer (15-bildirimler §6, 10-kargo §3): the merchant accepted a return. Manual
// and auto approval both reach this through `approveReturn`. A missing recipient or record succeeds
// silently, and return shipping details appear only when the record already carries them.
import type { JobHandler } from "../../../jobs/types"
import { buildReturnApprovedData, toNotificationLang } from "../types"
import { loadReturnLines } from "./returnLines"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

export const returnApprovedHandler: JobHandler = async (job, ctx) => {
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

  const lang = toNotificationLang(order.lang)
  const data = buildReturnApprovedData({
    number: order.number,
    customerName: customerName(customer),
    lines: ret.lines,
    returnCode: ret.returnCode,
    carrier: ret.carrier,
  })

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "return_approved",
    salesChannelId: order.channelId,
    lang,
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
