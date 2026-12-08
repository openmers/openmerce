// `order.placed` consumer (15-bildirimler §6): load the order, take the notification snapshot, then
// enqueue one `notify` row per recipient and channel. No e-mail on the order means there is nobody
// to notify, so the job succeeds without writing anything.
import { customers, orderLines, orders } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { encodeCrockford } from "../../ids"
import { enqueueStatement } from "../../outbox"
import {
  buildOrderPlacedData,
  NOTIFICATION_TYPES,
  type NotificationChannel,
  toNotificationLang,
} from "../types"

/** Topic of the delivery rows this handler writes; the delivery handler is registered under it. */
export const NOTIFY_SEND_TOPIC = "notify.send"

/**
 * Deterministic `public_id` from the source event and the recipient/channel. A retried or a second
 * delivery of the same event computes the same id, and the unique `outbox.public_id` stops a second
 * row even after the first one is already `sent` (`dedupe_key` alone only covers `pending` rows).
 */
export async function notificationPublicId(parts: readonly string[]): Promise<string> {
  const bytes = new TextEncoder().encode(parts.join("\u0000"))
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  return `evt_${encodeCrockford(digest, 10)}`
}

function customerName(customer: {
  email: string
  firstName: string | null
  lastName: string | null
}): string {
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ").trim()
  return name.length > 0 ? name : customer.email
}

export const orderPlacedHandler: JobHandler = async (job, ctx) => {
  const orderPublicId = job.payload.order
  if (typeof orderPublicId !== "string" || orderPublicId.length === 0) return
  const p = ctx.platform
  const [order] = await p.db
    .select({
      id: orders.id,
      number: orders.number,
      channelId: orders.channelId,
      customerId: orders.customerId,
      currency: orders.currency,
      subtotalNet: orders.subtotalNet,
      shippingTotal: orders.shippingTotal,
      totalGross: orders.totalGross,
      lang: orders.lang,
    })
    .from(orders)
    .where(eq(orders.publicId, orderPublicId))
    .limit(1)
  if (!order) return

  const [customer] = await p.db
    .select({
      email: customers.email,
      firstName: customers.firstName,
      lastName: customers.lastName,
    })
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1)
  const email = customer?.email.trim()
  if (!customer || !email) return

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

  const statements = []
  for (const channel of NOTIFICATION_TYPES.order_placed
    .channels as readonly NotificationChannel[]) {
    const publicId = await notificationPublicId([
      job.publicId,
      "order_placed",
      channel,
      email.toLowerCase(),
    ])
    statements.push(
      enqueueStatement(
        p.db,
        {
          publicId,
          kind: "notify",
          event: NOTIFY_SEND_TOPIC,
          payload: {
            type: "order_placed",
            channel,
            salesChannelId: order.channelId,
            lang,
            recipient: email,
            data,
          },
          // Same value as the id; the pending-row index is the second guard on concurrent ticks.
          dedupeKey: `notify:${publicId}`,
        },
        ctx.now,
      ),
    )
  }
  if (statements.length > 0) await p.atomic(statements)
}
