// Shared fan-out for the notify consumers (15-bildirimler §6): load the order and its e-mail
// recipient, then write one `notify` row per channel with an id derived from the source event.
// A missing order, customer or e-mail means there is nobody to notify, so the caller succeeds.
import { customers, orders } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../../platform"
import { encodeCrockford } from "../../ids"
import { enqueueStatement } from "../../outbox"
import {
  NOTIFICATION_TYPES,
  type NotificationChannel,
  type NotificationLang,
  type NotificationTypeCode,
} from "../types"

/** Topic of the delivery rows these handlers write; the delivery handler is registered under it. */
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

export type NotificationOrder = {
  id: number
  number: string
  channelId: number
  customerId: number
  currency: string
  subtotalNet: number
  shippingTotal: number
  totalGross: number
  paymentStatus: string
  lang: string
}

export type NotificationCustomer = {
  email: string
  firstName: string | null
  lastName: string | null
  /** `null` for a guest (no account). */
  userId?: number | null
}

export type OrderRecipient = {
  order: NotificationOrder
  customer: NotificationCustomer
  email: string
}

/** The order plus its customer; `null` when either is missing or the e-mail is empty. */
export async function loadOrderRecipient(
  p: Pick<Platform, "db">,
  orderPublicId: string,
): Promise<OrderRecipient | null> {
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
      paymentStatus: orders.paymentStatus,
      lang: orders.lang,
    })
    .from(orders)
    .where(eq(orders.publicId, orderPublicId))
    .limit(1)
  if (!order) return null

  const [customer] = await p.db
    .select({
      email: customers.email,
      firstName: customers.firstName,
      lastName: customers.lastName,
      userId: customers.userId,
    })
    .from(customers)
    .where(eq(customers.id, order.customerId))
    .limit(1)
  const email = customer?.email.trim()
  if (!customer || !email) return null

  return { order, customer, email }
}

export function customerName(customer: NotificationCustomer): string {
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ").trim()
  return name.length > 0 ? name : customer.email
}

export type NotifyRowsInput = {
  now: number
  sourcePublicId: string
  type: NotificationTypeCode
  salesChannelId: number | null
  lang: NotificationLang
  recipient: string
  data: unknown
}

/** One `notify` row per channel of the type, each guarded by the deterministic id. */
export async function buildNotifyStatements(
  p: Pick<Platform, "db">,
  input: NotifyRowsInput,
): Promise<AtomicStatement[]> {
  const statements: AtomicStatement[] = []
  for (const channel of NOTIFICATION_TYPES[input.type].channels as readonly NotificationChannel[]) {
    const publicId = await notificationPublicId([
      input.sourcePublicId,
      input.type,
      channel,
      input.recipient.toLowerCase(),
    ])
    statements.push(
      enqueueStatement(
        p.db,
        {
          publicId,
          kind: "notify",
          event: NOTIFY_SEND_TOPIC,
          payload: {
            type: input.type,
            channel,
            salesChannelId: input.salesChannelId,
            lang: input.lang,
            recipient: input.recipient,
            data: input.data,
          },
          // Same value as the id; the pending-row index is the second guard on concurrent ticks.
          dedupeKey: `notify:${publicId}`,
        },
        input.now,
      ),
    )
  }
  return statements
}
