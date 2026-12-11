// `order_delivered` notification (15-bildirimler §2, 10-kargo §6): a physical shipment reached the
// customer. The snapshot lists the lines in that shipment; a missing recipient or a digital shipment
// emits nothing.
import { z } from "zod"
import { personalizationRows } from "./personalization"
import type { NotificationTypeDefinition } from "./registry"

export const orderDeliveredDataSchema = z.object({
  number: z.string(),
  customerName: z.string(),
  lines: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().int().nonnegative(),
      personalization: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
    }),
  ),
})

export type OrderDeliveredData = z.infer<typeof orderDeliveredDataSchema>

export type OrderDeliveredSource = {
  number: string
  customerName: string
  lines: readonly {
    name: string
    quantity: number
    personalization?: Record<string, unknown> | null
  }[]
}

export function buildOrderDeliveredData(source: OrderDeliveredSource): OrderDeliveredData {
  return {
    number: source.number,
    customerName: source.customerName,
    lines: source.lines.map((line) => ({
      name: line.name,
      quantity: line.quantity,
      personalization: personalizationRows(line.personalization),
    })),
  }
}

const en = {
  subject: "Your order {{ number }} has been delivered",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>Your order <strong>{{ number }}</strong> has been delivered.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "<p>We hope you enjoy it.</p>",
  text:
    "Hi {{ customerName }},\n\n" +
    "Your order {{ number }} has been delivered.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}",
}

const tr = {
  subject: "{{ number }} numaralı siparişiniz teslim edildi",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p><strong>{{ number }}</strong> numaralı siparişiniz teslim edildi.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "<p>İyi günlerde kullanmanızı dileriz.</p>",
  text:
    "Merhaba {{ customerName }},\n\n" +
    "{{ number }} numaralı siparişiniz teslim edildi.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}",
}

/** Data used by admin previews and test sends; satisfies `orderDeliveredDataSchema`. */
export const orderDeliveredSample: OrderDeliveredData = {
  number: "ORD-1001",
  customerName: "Ada Lovelace",
  lines: [{ name: "Sample item", quantity: 1, personalization: [] }],
}

export const orderDeliveredType = {
  code: "order_delivered",
  channels: ["email"] as const,
  dataSchema: orderDeliveredDataSchema,
  defaultTemplates: { en, tr },
  sample: orderDeliveredSample,
} satisfies NotificationTypeDefinition
