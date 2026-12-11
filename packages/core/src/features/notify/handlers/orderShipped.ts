// `fulfillment.shipped` consumer (15-bildirimler §6, 10-kargo §6): one shipment left the warehouse.
// Only a physical shipment is a customer shipping notice; a digital or since cancelled one succeeds
// silently, as does a missing recipient or record.
import { fulfillmentLines, fulfillments, orderLines } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { buildOrderShippedData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName, loadOrderRecipient } from "./shared"

const TRACKING_PLACEHOLDERS = ["{tracking_number}", "{trackingNumber}"]

/** Replaces the optional template's tracking placeholder; a placeholder without a number is unusable. */
function trackingUrl(template: string | null, trackingNumber: string | null): string | null {
  if (!template) return null
  const hasPlaceholder = TRACKING_PLACEHOLDERS.some((token) => template.includes(token))
  if (!hasPlaceholder) return template
  if (!trackingNumber) return null
  let url = template
  for (const token of TRACKING_PLACEHOLDERS) {
    url = url.replaceAll(token, encodeURIComponent(trackingNumber))
  }
  return url
}

export const orderShippedHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  const fulfillmentPublicId = job.payload.fulfillment
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  if (typeof fulfillmentPublicId !== "string" || fulfillmentPublicId.length === 0) return
  const p = ctx.platform

  const loaded = await loadOrderRecipient(p, orderPublicId)
  if (!loaded) return
  const { order, customer, email } = loaded

  const [fulfillment] = await p.db
    .select({
      id: fulfillments.id,
      kind: fulfillments.kind,
      state: fulfillments.state,
      carrier: fulfillments.carrier,
      trackingNumber: fulfillments.trackingNumber,
      trackingUrlTemplate: fulfillments.trackingUrlTemplate,
    })
    .from(fulfillments)
    .where(and(eq(fulfillments.publicId, fulfillmentPublicId), eq(fulfillments.orderId, order.id)))
    .limit(1)
  if (!fulfillment) return
  if (fulfillment.kind !== "physical" || fulfillment.state === "cancelled") return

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
  const data = buildOrderShippedData({
    number: order.number,
    customerName: customerName(customer),
    lines,
    carrier: fulfillment.carrier,
    trackingNumber: fulfillment.trackingNumber,
    trackingUrl: trackingUrl(fulfillment.trackingUrlTemplate, fulfillment.trackingNumber),
  })

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "order_shipped",
    salesChannelId: order.channelId,
    lang,
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
