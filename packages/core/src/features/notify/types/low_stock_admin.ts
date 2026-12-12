// `low_stock_admin` notification (SIRA 238): admins learn that a variant's sellable quantity
// crossed from above the channel threshold to at-or-below it. The threshold crossing is detected
// once at the stock write; the e-mail is English-only for now.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

export const lowStockAdminDataSchema = z.object({
  productName: z.string(),
  variantName: z.string(),
  available: z.string(),
  threshold: z.string(),
  link: z.string(),
})

export type LowStockAdminData = z.infer<typeof lowStockAdminDataSchema>

export type LowStockAdminSource = {
  productName: string
  variantName: string
  available: number
  threshold: number
  link: string
}

export function buildLowStockAdminData(source: LowStockAdminSource): LowStockAdminData {
  return {
    productName: source.productName,
    variantName: source.variantName,
    available: String(source.available),
    threshold: String(source.threshold),
    link: source.link,
  }
}

const en = {
  subject: "Low stock: {{ productName }}",
  html:
    "<p><strong>{{ productName }}</strong> is at or below its low-stock threshold.</p>" +
    "<p>Variant: {{ variantName }}<br>Available: {{ available }}<br>Threshold: {{ threshold }}</p>" +
    '<p><a href="{{ link }}">Open stock</a></p>',
  text:
    "{{ productName }} is at or below its low-stock threshold.\n\n" +
    "Variant: {{ variantName }}\nAvailable: {{ available }}\nThreshold: {{ threshold }}\n\n" +
    "Open stock: {{ link }}\n",
}

/** Data used by admin previews and test sends; satisfies `lowStockAdminDataSchema`. */
export const lowStockAdminSample: LowStockAdminData = {
  productName: "Linen shirt",
  variantName: "LINEN-S-BEIGE",
  available: "3",
  threshold: "5",
  link: "https://example.com/admin/stock",
}

export const lowStockAdminType = {
  code: "low_stock_admin",
  channels: ["email"] as const,
  dataSchema: lowStockAdminDataSchema,
  // SIRA 238: the admin e-mail is English, so both language slots use the English templates.
  defaultTemplates: { en, tr: en },
  sample: lowStockAdminSample,
} satisfies NotificationTypeDefinition
