// `order_cancelled` notification (15-bildirimler §2, 07-siparis §5): the order was cancelled before
// shipment. The text tells the customer whether money was taken, so a paid or refunded order gets a
// refund note while an unpaid one says nothing was charged. No line snapshot: the order never ships.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

export const orderCancelledDataSchema = z.object({
  number: z.string(),
  customerName: z.string(),
  /** `true` when the order had a successful payment that a cancellation refunds. */
  refunded: z.boolean(),
})

export type OrderCancelledData = z.infer<typeof orderCancelledDataSchema>

export type OrderCancelledSource = {
  number: string
  customerName: string
  paymentStatus: string
}

/** Payment states where money was taken, so the customer expects a refund note. */
const CHARGED_PAYMENT_STATUSES = new Set(["paid", "partially_refunded", "refunded"])

export function buildOrderCancelledData(source: OrderCancelledSource): OrderCancelledData {
  return {
    number: source.number,
    customerName: source.customerName,
    refunded: CHARGED_PAYMENT_STATUSES.has(source.paymentStatus),
  }
}

const en = {
  subject: "Your order {{ number }} has been cancelled",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>Your order <strong>{{ number }}</strong> has been cancelled.</p>" +
    "{{#if refunded}}<p>If you were charged, a refund is on its way.</p>" +
    "{{else}}<p>You were not charged for this order.</p>{{/if}}",
  text:
    "Hi {{ customerName }},\n\n" +
    "Your order {{ number }} has been cancelled.\n" +
    "{{#if refunded}}If you were charged, a refund is on its way.{{else}}You were not charged for this order.{{/if}}\n",
}

const tr = {
  subject: "{{ number }} numaralı siparişiniz iptal edildi",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p><strong>{{ number }}</strong> numaralı siparişiniz iptal edildi.</p>" +
    "{{#if refunded}}<p>Ödeme yaptıysanız ücret iadesi yolda.</p>" +
    "{{else}}<p>Bu sipariş için ödeme alınmadı.</p>{{/if}}",
  text:
    "Merhaba {{ customerName }},\n\n" +
    "{{ number }} numaralı siparişiniz iptal edildi.\n" +
    "{{#if refunded}}Ödeme yaptıysanız ücret iadesi yolda.{{else}}Bu sipariş için ödeme alınmadı.{{/if}}\n",
}

/** Data used by admin previews and test sends; satisfies `orderCancelledDataSchema`. */
export const orderCancelledSample: OrderCancelledData = {
  number: "ORD-1001",
  customerName: "Ada Lovelace",
  refunded: true,
}

export const orderCancelledType = {
  code: "order_cancelled",
  channels: ["email"] as const,
  dataSchema: orderCancelledDataSchema,
  defaultTemplates: { en, tr },
  sample: orderCancelledSample,
} satisfies NotificationTypeDefinition
