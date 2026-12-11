// `payment_pending` notification (15-bildirimler §2, 06-odeme §9): an order placed with a manual
// payment method that has not been paid yet. The `order_placed` handler sends this type instead
// of `order_placed` for such an order, so the customer receives one e-mail, not two.
import { z } from "zod"
import { formatPrice } from "../../../lib/money"
import type { NotificationLang, NotificationTypeDefinition } from "./registry"

export const paymentPendingDataSchema = z.object({
  number: z.string(),
  customerName: z.string(),
  currency: z.string(),
  amount: z.string(),
  instructions: z.string().optional(),
  /** Guest order id; delivery signs it into `url`, never stored with the token. */
  order: z.string().optional(),
  url: z.string().optional(),
})

export type PaymentPendingData = z.infer<typeof paymentPendingDataSchema>

export type PaymentPendingSource = {
  number: string
  customerName: string
  currency: string
  amountDue: number
  instructions?: string | null
}

const LOCALES: Record<NotificationLang, string> = { en: "en-US", tr: "tr-TR" }

/** Formats the amount due with the order currency and the notification language. */
export function buildPaymentPendingData(
  source: PaymentPendingSource,
  lang: NotificationLang,
): PaymentPendingData {
  const instructions = source.instructions?.trim()
  return {
    number: source.number,
    customerName: source.customerName,
    currency: source.currency,
    amount: formatPrice(source.amountDue, source.currency, LOCALES[lang]),
    ...(instructions && instructions.length > 0 ? { instructions } : {}),
  }
}

const en = {
  subject: "We received order {{ number }}: payment due",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>We received your order <strong>{{ number }}</strong>. The amount still to be paid is " +
    "<strong>{{ amount }}</strong>.</p>" +
    "{{#if instructions}}<p>{{ instructions }}</p>{{/if}}" +
    '{{#if url}}<p><a href="{{ url }}">View your order</a></p>{{/if}}',
  text:
    "Hi {{ customerName }},\n\n" +
    "We received your order {{ number }}. The amount still to be paid is {{ amount }}.\n" +
    "{{#if instructions}}{{ instructions }}\n{{/if}}" +
    "{{#if url}}View your order: {{ url }}\n{{/if}}",
}

const tr = {
  subject: "{{ number }} numaralı siparişinizi aldık: ödeme bekliyor",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p><strong>{{ number }}</strong> numaralı siparişinizi aldık. Ödenecek tutar " +
    "<strong>{{ amount }}</strong>.</p>" +
    "{{#if instructions}}<p>{{ instructions }}</p>{{/if}}" +
    '{{#if url}}<p><a href="{{ url }}">Siparişinizi görüntüleyin</a></p>{{/if}}',
  text:
    "Merhaba {{ customerName }},\n\n" +
    "{{ number }} numaralı siparişinizi aldık. Ödenecek tutar {{ amount }}.\n" +
    "{{#if instructions}}{{ instructions }}\n{{/if}}" +
    "{{#if url}}Siparişinizi görüntüleyin: {{ url }}\n{{/if}}",
}

/** Data used by admin previews and test sends; satisfies `paymentPendingDataSchema`. */
export const paymentPendingSample: PaymentPendingData = {
  number: "ORD-1001",
  customerName: "Ada Lovelace",
  currency: "USD",
  amount: "$45.00",
}

export const paymentPendingType = {
  code: "payment_pending",
  channels: ["email"] as const,
  dataSchema: paymentPendingDataSchema,
  defaultTemplates: { en, tr },
  sample: paymentPendingSample,
} satisfies NotificationTypeDefinition
