// `return.approved` consumer (15-bildirimler §6, 10-kargo §3): the merchant accepted a return. Manual
// and auto approval both reach this through `approveReturn`. A missing recipient or record succeeds
// silently, and return shipping details appear only when the record already carries them.
import { orderLines, returns } from "@openmers/db"
import { and, eq, inArray } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { buildReturnApprovedData, toNotificationLang } from "../types"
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

  const [ret] = await p.db
    .select({
      lines: returns.lines,
      returnCode: returns.returnCode,
      carrier: returns.shipmentCarrier,
    })
    .from(returns)
    .where(and(eq(returns.publicId, returnPublicId), eq(returns.orderId, order.id)))
    .limit(1)
  if (!ret) return

  const stored = Array.isArray(ret.lines) ? ret.lines : []
  if (stored.length === 0) return
  const ids = stored.map((line) => line.order_line_id)
  const rows = await p.db
    .select({
      id: orderLines.id,
      name: orderLines.name,
      personalization: orderLines.personalization,
    })
    .from(orderLines)
    .where(inArray(orderLines.id, ids))
  const byId = new Map(rows.map((row) => [row.id, row]))
  const lines = stored.map((line) => {
    const row = byId.get(line.order_line_id)
    return {
      name: row?.name ?? "",
      quantity: line.quantity,
      personalization: row?.personalization ?? null,
    }
  })

  const lang = toNotificationLang(order.lang)
  const data = buildReturnApprovedData({
    number: order.number,
    customerName: customerName(customer),
    lines,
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
