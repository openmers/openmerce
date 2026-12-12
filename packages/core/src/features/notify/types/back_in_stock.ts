// `back_in_stock` notification: one mail per subscription when the variant can be ordered again. The
// product name is escaped by the template engine; the link is present only when the channel has a
// primary domain. Marketing: it carries the signed unsubscribe footer and one-click headers.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

export const backInStockDataSchema = z.object({
  productName: z.string(),
  url: z.string().optional(),
})

export type BackInStockData = z.infer<typeof backInStockDataSchema>

const en = {
  subject: "{{ productName }} is back in stock",
  html:
    "<p>Good news: <strong>{{ productName }}</strong> is back in stock.</p>" +
    '{{#if url}}<p><a href="{{ url }}">View the product</a></p>{{/if}}',
  text:
    "Good news: {{ productName }} is back in stock.\n" +
    "{{#if url}}\nView the product: {{ url }}\n{{/if}}",
}

const tr = {
  subject: "{{ productName }} yeniden stokta",
  html:
    "<p>Müjde: <strong>{{ productName }}</strong> yeniden stokta.</p>" +
    '{{#if url}}<p><a href="{{ url }}">Ürüne gidin</a></p>{{/if}}',
  text:
    "Müjde: {{ productName }} yeniden stokta.\n" + "{{#if url}}\nÜrüne gidin: {{ url }}\n{{/if}}",
}

/** Data used by admin previews and test sends; satisfies `backInStockDataSchema`. */
export const backInStockSample: BackInStockData = {
  productName: "Sample item",
  url: "https://shop.example.com/products/sample-item",
}

export const backInStockType = {
  code: "back_in_stock",
  channels: ["email"] as const,
  dataSchema: backInStockDataSchema,
  defaultTemplates: { en, tr },
  sample: backInStockSample,
  marketing: true,
} satisfies NotificationTypeDefinition
