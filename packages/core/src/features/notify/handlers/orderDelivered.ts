// `fulfillment.delivered` consumer (15-bildirimler §6, 10-kargo §6): a shipment reached the customer.
// Only a physical shipment is a delivery notice; a missing recipient or record succeeds silently.
import { fulfillmentLines, fulfillments, orderLines } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { buildOrderDeliveredData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

export const orderDeliveredHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  const fulfillmentPublicId = job.payload.fulfillment
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  if (typeof fulfillmentPublicId !== "string" || fulfillmentPublicId.length === 0) return
  const p = ctx.platform

  const loaded = await loadOrderRecipient(p, orderPublicId)
  if (!loaded) return
  const { order, customer, email } = loaded

  const [fulfillment] = await p.db
    .select({ id: fulfillments.id, kind: fulfillments.kind })
    .from(fulfillments)
    .where(and(eq(fulfillments.publicId, fulfillmentPublicId), eq(fulfillments.orderId, order.id)))
    .limit(1)
  if (fulfillment?.kind !== "physical") return

  const lines = await p.db
    .select({
      name: orderLines.name,
      quantity: fulfillmentLines.quantity,
      personalization: orderLines.personalization,
    })
    .from(fulfillmentLines)
    .innerJoin(orderLines, eq(orderLines.id, fulfillmentLines.orderLineId))
    .where(eq(fulfillmentLines.fulfillmentId, fulfillment.id))
  if (lines.length === 0) return

  const lang = toNotificationLang(order.lang)
  const data = buildOrderDeliveredData({
    number: order.number,
    customerName: customerName(customer),
    lines,
  })

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "order_delivered",
    salesChannelId: order.channelId,
    lang,
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
