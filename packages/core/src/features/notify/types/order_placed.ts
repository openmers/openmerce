// `order_placed` notification (15-bildirimler §2): the snapshot is taken from the settled order, so a
// late e-mail still shows the amount that was actually charged. Money is formatted once, at snapshot
// time, because the template language has no formatting helpers.
import { z } from "zod"
import { formatPrice } from "../../../lib/money"
import { personalizationRows } from "./personalization"
import type { NotificationLang, NotificationTypeDefinition } from "./registry"

export const orderPlacedDataSchema = z.object({
  number: z.string(),
  customerName: z.string(),
  currency: z.string(),
  subtotal: z.string(),
  shipping: z.string(),
  total: z.string(),
  lines: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().int().nonnegative(),
      total: z.string(),
      personalization: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
    }),
  ),
  /** Guest order id; delivery signs it into `url`, never stored with the token. */
  order: z.string().optional(),
  url: z.string().optional(),
})

export type OrderPlacedData = z.infer<typeof orderPlacedDataSchema>

export type OrderPlacedSource = {
  number: string
  currency: string
  subtotalNet: number
  shippingTotal: number
  totalGross: number
  customerName: string
  lines: readonly {
    name: string
    quantity: number
    unitPriceGross: number
    personalization?: Record<string, unknown> | null
  }[]
}

const LOCALES: Record<NotificationLang, string> = { en: "en-US", tr: "tr-TR" }

/** Formats every amount in the snapshot with the order currency and the notification language. */
export function buildOrderPlacedData(
  source: OrderPlacedSource,
  lang: NotificationLang,
): OrderPlacedData {
  const locale = LOCALES[lang]
  const money = (minor: number) => formatPrice(minor, source.currency, locale)
  return {
    number: source.number,
    customerName: source.customerName,
    currency: source.currency,
    subtotal: money(source.subtotalNet),
    shipping: money(source.shippingTotal),
    total: money(source.totalGross),
    lines: source.lines.map((line) => ({
      name: line.name,
      quantity: line.quantity,
      total: money(line.unitPriceGross * line.quantity),
      personalization: personalizationRows(line.personalization),
    })),
  }
}

const en = {
  subject: "Your order {{ number }} is confirmed",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>Thanks for your order <strong>{{ number }}</strong>.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }} — {{ total }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "<p>Subtotal: {{ subtotal }}<br>Shipping: {{ shipping }}<br>" +
    "<strong>Total: {{ total }}</strong></p>" +
    '{{#if url}}<p><a href="{{ url }}">View your order</a></p>{{/if}}',
  text:
    "Hi {{ customerName }},\n\n" +
    "Thanks for your order {{ number }}.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }} - {{ total }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}" +
    "\nSubtotal: {{ subtotal }}\nShipping: {{ shipping }}\nTotal: {{ total }}\n" +
    "{{#if url}}\nView your order: {{ url }}\n{{/if}}",
}

const tr = {
  subject: "{{ number }} numaralı siparişiniz alındı",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p><strong>{{ number }}</strong> numaralı siparişiniz için teşekkürler.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }} — {{ total }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "<p>Ara toplam: {{ subtotal }}<br>Kargo: {{ shipping }}<br>" +
    "<strong>Toplam: {{ total }}</strong></p>" +
    '{{#if url}}<p><a href="{{ url }}">Siparişinizi görüntüleyin</a></p>{{/if}}',
  text:
    "Merhaba {{ customerName }},\n\n" +
    "{{ number }} numaralı siparişiniz için teşekkürler.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }} - {{ total }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}" +
    "\nAra toplam: {{ subtotal }}\nKargo: {{ shipping }}\nToplam: {{ total }}\n" +
    "{{#if url}}\nSiparişinizi görüntüleyin: {{ url }}\n{{/if}}",
}

/** Data used by admin previews and test sends; satisfies `orderPlacedDataSchema`. */
export const orderPlacedSample: OrderPlacedData = {
  number: "ORD-1001",
  customerName: "Ada Lovelace",
  currency: "USD",
  subtotal: "$40.00",
  shipping: "$5.00",
  total: "$45.00",
  lines: [
    {
      name: "Sample item",
      quantity: 1,
      total: "$40.00",
      personalization: [{ label: "engraving", value: "Ada" }],
    },
  ],
  url: "https://example.com/order?token=otk_sample",
}

export const orderPlacedType = {
  code: "order_placed",
  channels: ["email"] as const,
  dataSchema: orderPlacedDataSchema,
  defaultTemplates: { en, tr },
  sample: orderPlacedSample,
} satisfies NotificationTypeDefinition
