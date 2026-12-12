// `cart_reminder` notification (15-bildirimler §2): one reminder for a signed-in customer's idle
// cart. Item names are escaped by the template engine; the link is present only when the channel
// has a primary domain.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

export const cartReminderDataSchema = z.object({
  customerName: z.string(),
  lines: z.array(z.object({ name: z.string(), quantity: z.number().int().positive() })),
  url: z.string().optional(),
})

export type CartReminderData = z.infer<typeof cartReminderDataSchema>

const en = {
  subject: "You left something in your cart",
  html:
    "<p>Hi {{ customerName }},</p>" +
    "<p>These items are still waiting in your cart:</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}</li>{{/each}}</ul>" +
    '{{#if url}}<p><a href="{{ url }}">View your cart</a></p>{{/if}}',
  text:
    "Hi {{ customerName }},\n\n" +
    "These items are still waiting in your cart:\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}\n{{/each}}" +
    "{{#if url}}\nView your cart: {{ url }}\n{{/if}}",
}

const tr = {
  subject: "Sepetinizde ürünler sizi bekliyor",
  html:
    "<p>Merhaba {{ customerName }},</p>" +
    "<p>Bu ürünler hâlâ sepetinizde bekliyor:</p>" +
    "<ul>{{#each lines}}<li>{{ name }} &times; {{ quantity }}</li>{{/each}}</ul>" +
    '{{#if url}}<p><a href="{{ url }}">Sepetinize gidin</a></p>{{/if}}',
  text:
    "Merhaba {{ customerName }},\n\n" +
    "Bu ürünler hâlâ sepetinizde bekliyor:\n" +
    "{{#each lines}}- {{ name }} x {{ quantity }}\n{{/each}}" +
    "{{#if url}}\nSepetinize gidin: {{ url }}\n{{/if}}",
}

/** Data used by admin previews and test sends; satisfies `cartReminderDataSchema`. */
export const cartReminderSample: CartReminderData = {
  customerName: "Ada Lovelace",
  lines: [{ name: "Sample item", quantity: 1 }],
  url: "https://shop.example.com/cart",
}

export const cartReminderType = {
  code: "cart_reminder",
  channels: ["email"] as const,
  dataSchema: cartReminderDataSchema,
  defaultTemplates: { en, tr },
  sample: cartReminderSample,
  marketing: true,
} satisfies NotificationTypeDefinition
