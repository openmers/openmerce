// `refund_settled` notification (15-bildirimler §2, 06-payments §5): money is formatted once, at
// snapshot time, because the template language has no formatting helpers. The locale follows the
// order's notification language.
import { z } from "zod"
import { formatPrice } from "../../../lib/money"
import type { NotificationLang, NotificationTypeDefinition } from "./registry"

export const refundSettledDataSchema = z.object({
  number: z.string(),
  customerName: z.string(),
  currency: z.string(),
  amount: z.string(),
})

export type RefundSettledData = z.infer<typeof refundSettledDataSchema>

export type RefundSettledSource = {
  number: string
  customerName: string
  currency: string
  amount: number
}

const LOCALES: Record<NotificationLang, string> = { en: "en-US", tr: "tr-TR" }

/** Formats the refunded amount with the refund currency and the notification language. */
export function buildRefundSettledData(
  source: RefundSettledSource,
  lang: NotificationLang,
): RefundSettledData {
  return {
    number: source.number,
    customerName: source.customerName,
    currency: source.currency,
    amount: formatPrice(source.amount, source.currency, LOCALES[lang]),
  }
}

const en = {
  subject: "Refund issued for order {{ number }}",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>We refunded <strong>{{ amount }}</strong> for order <strong>{{ number }}</strong>.</p>",
  text: "Hi {{ customerName }},\n\n" + "We refunded {{ amount }} for order {{ number }}.\n",
}

const tr = {
  subject: "{{ number }} numaralı siparişiniz için iade yapıldı",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p><strong>{{ number }}</strong> numaralı siparişiniz için <strong>{{ amount }}</strong> iade ettik.</p>",
  text:
    "Merhaba {{ customerName }},\n\n" +
    "{{ number }} numaralı siparişiniz için {{ amount }} iade ettik.\n",
}

/** Data used by admin previews and test sends; satisfies `refundSettledDataSchema`. */
export const refundSettledSample: RefundSettledData = {
  number: "ORD-1001",
  customerName: "Ada Lovelace",
  currency: "USD",
  amount: "$45.00",
}

export const refundSettledType = {
  code: "refund_settled",
  channels: ["email"] as const,
  dataSchema: refundSettledDataSchema,
  defaultTemplates: { en, tr },
  sample: refundSettledSample,
} satisfies NotificationTypeDefinition
