// `return_approved` notification (15-bildirimler §2, 10-kargo §3): the merchant accepted a return.
// The snapshot lists the returned lines and, only when the record already carries them, the return
// shipping barcode and carrier.
import { z } from "zod"
import { personalizationRows } from "./personalization"
import type { NotificationTypeDefinition } from "./registry"

export const returnApprovedDataSchema = z.object({
  number: z.string(),
  customerName: z.string(),
  lines: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().int().nonnegative(),
      personalization: z.array(z.object({ label: z.string(), value: z.string() })).default([]),
    }),
  ),
  returnCode: z.string().optional(),
  carrier: z.string().optional(),
})

export type ReturnApprovedData = z.infer<typeof returnApprovedDataSchema>

export type ReturnApprovedSource = {
  number: string
  customerName: string
  lines: readonly {
    name: string
    quantity: number
    personalization?: Record<string, unknown> | null
  }[]
  returnCode?: string | null
  carrier?: string | null
}

function clean(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export function buildReturnApprovedData(source: ReturnApprovedSource): ReturnApprovedData {
  const returnCode = clean(source.returnCode)
  const carrier = clean(source.carrier)
  return {
    number: source.number,
    customerName: source.customerName,
    lines: source.lines.map((line) => ({
      name: line.name,
      quantity: line.quantity,
      personalization: personalizationRows(line.personalization),
    })),
    ...(returnCode ? { returnCode } : {}),
    ...(carrier ? { carrier } : {}),
  }
}

const en = {
  subject: "Your return for order {{ number }} is approved",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>Your return for order <strong>{{ number }}</strong> is approved.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "{{#if returnCode}}<p>Return code: {{ returnCode }}</p>{{/if}}" +
    "{{#if carrier}}<p>Carrier: {{ carrier }}</p>{{/if}}",
  text:
    "Hi {{ customerName }},\n\n" +
    "Your return for order {{ number }} is approved.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}" +
    "{{#if returnCode}}Return code: {{ returnCode }}\n{{/if}}" +
    "{{#if carrier}}Carrier: {{ carrier }}\n{{/if}}",
}

const tr = {
  subject: "{{ number }} numaralı sipariş iadeniz onaylandı",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p><strong>{{ number }}</strong> numaralı siparişiniz için iadeniz onaylandı.</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}" +
    "{{#each personalization}}<br><small>{{ label }}: {{ value }}</small>{{/each}}</li>" +
    "{{/each}}</ul>" +
    "{{#if returnCode}}<p>İade kodu: {{ returnCode }}</p>{{/if}}" +
    "{{#if carrier}}<p>Taşıyıcı: {{ carrier }}</p>{{/if}}",
  text:
    "Merhaba {{ customerName }},\n\n" +
    "{{ number }} numaralı siparişiniz için iadeniz onaylandı.\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}" +
    "{{#each personalization}}\n  {{ label }}: {{ value }}{{/each}}\n{{/each}}" +
    "{{#if returnCode}}İade kodu: {{ returnCode }}\n{{/if}}" +
    "{{#if carrier}}Taşıyıcı: {{ carrier }}\n{{/if}}",
}

/** Data used by admin previews and test sends; satisfies `returnApprovedDataSchema`. */
export const returnApprovedSample: ReturnApprovedData = {
  number: "ORD-1001",
  customerName: "Ada Lovelace",
  lines: [{ name: "Sample item", quantity: 1, personalization: [] }],
  returnCode: "RMA-1001",
  carrier: "Sample Carrier",
}

export const returnApprovedType = {
  code: "return_approved",
  channels: ["email"] as const,
  dataSchema: returnApprovedDataSchema,
  defaultTemplates: { en, tr },
  sample: returnApprovedSample,
} satisfies NotificationTypeDefinition
