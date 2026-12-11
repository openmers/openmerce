// `order_shipped` notification (15-bildirimler §2, 10-kargo §6): the snapshot lists the lines in one
// shipment and the carrier/tracking details. A tracking URL becomes a link only when it parses as
// http(s); any other scheme is dropped so a template cannot inject a `javascript:` link.
import { z } from "zod"
import { personalizationRows } from "./personalization"
import type { NotificationTypeDefinition } from "./registry"

export const orderShippedDataSchema = z.object({
  number: z.string(),
  customerName: z.string(),
  lines: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().int().nonnegative(),
      personalization: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
    }),
  ),
  carrier: z.string().optional(),
  trackingNumber: z.string().optional(),
  trackingUrl: z.string().optional(),
})

export type OrderShippedData = z.infer<typeof orderShippedDataSchema>

export type OrderShippedSource = {
  number: string
  customerName: string
  lines: readonly {
    name: string
    quantity: number
    personalization?: Record<string, unknown> | null
  }[]
  carrier?: string | null
  trackingNumber?: string | null
  trackingUrl?: string | null
}

function clean(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : undefined
}

/** Only an absolute `http:`/`https:` URL may reach the template's link block. */
function safeTrackingUrl(value: string | null | undefined): string | undefined {
  const raw = clean(value)
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined
  } catch {
    return undefined
  }
}

export function buildOrderShippedData(source: OrderShippedSource): OrderShippedData {
  const carrier = clean(source.carrier)
  const trackingNumber = clean(source.trackingNumber)
  const trackingUrl = safeTrackingUrl(source.trackingUrl)
  return {
    number: source.number,
    customerName: source.customerName,
    lines: source.lines.map((line) => ({
      name: line.name,
      quantity: line.quantity,
      personalization: personalizationRows(line.personalization),
    })),
    ...(carrier ? { carrier } : {}),
    ...(trackingNumber ? { trackingNumber } : {}),
    ...(trackingUrl ? { trackingUrl } : {}),
  }
}

const en = {
  subject: "Your order {{ number }} has shipped",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>Your order <strong>{{ number }}</strong> is on its way.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "{{#if carrier}}<p>Carrier: {{ carrier }}</p>{{/if}}" +
    "{{#if trackingNumber}}<p>Tracking number: {{ trackingNumber }}</p>{{/if}}" +
    '{{#if trackingUrl}}<p><a href="{{ trackingUrl }}">Track your shipment</a></p>{{/if}}',
  text:
    "Hi {{ customerName }},\n\n" +
    "Your order {{ number }} is on its way.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}" +
    "{{#if carrier}}Carrier: {{ carrier }}\n{{/if}}" +
    "{{#if trackingNumber}}Tracking number: {{ trackingNumber }}\n{{/if}}" +
    "{{#if trackingUrl}}Track your shipment: {{ trackingUrl }}\n{{/if}}",
}

const tr = {
  subject: "{{ number }} numaralı siparişiniz yola çıktı",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p><strong>{{ number }}</strong> numaralı siparişiniz yola çıktı.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "{{#if carrier}}<p>Taşıyıcı: {{ carrier }}</p>{{/if}}" +
    "{{#if trackingNumber}}<p>Takip numarası: {{ trackingNumber }}</p>{{/if}}" +
    '{{#if trackingUrl}}<p><a href="{{ trackingUrl }}">Gönderinizi takip edin</a></p>{{/if}}',
  text:
    "Merhaba {{ customerName }},\n\n" +
    "{{ number }} numaralı siparişiniz yola çıktı.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}" +
    "{{#if carrier}}Taşıyıcı: {{ carrier }}\n{{/if}}" +
    "{{#if trackingNumber}}Takip numarası: {{ trackingNumber }}\n{{/if}}" +
    "{{#if trackingUrl}}Gönderinizi takip edin: {{ trackingUrl }}\n{{/if}}",
}

/** Data used by admin previews and test sends; satisfies `orderShippedDataSchema`. */
export const orderShippedSample: OrderShippedData = {
  number: "ORD-1001",
  customerName: "Ada Lovelace",
  lines: [{ name: "Sample item", quantity: 1, personalization: [] }],
  carrier: "Sample Carrier",
  trackingNumber: "TRACK-1001",
  trackingUrl: "https://example.com/track/1001",
}

export const orderShippedType = {
  code: "order_shipped",
  channels: ["email"] as const,
  dataSchema: orderShippedDataSchema,
  defaultTemplates: { en, tr },
  sample: orderShippedSample,
} satisfies NotificationTypeDefinition
