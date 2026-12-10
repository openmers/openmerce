// `admin_invite` notification (08-kimlik-dogrulama §4): the invite link carries a one-time secret
// in its fragment. It travels only in the outbox payload and the rendered message; it is never
// written to `notification_log`, and the payload is scrubbed once the row is sent or dead.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

export const adminInviteDataSchema = z.object({
  email: z.string(),
  name: z.string(),
  url: z.string().optional(),
})

export type AdminInviteData = z.infer<typeof adminInviteDataSchema>

/** Snapshot from the `admin.invite` outbox payload. */
export function buildAdminInviteData(payload: Record<string, unknown>): AdminInviteData {
  return {
    email: typeof payload.email === "string" ? payload.email.trim() : "",
    name: typeof payload.name === "string" ? payload.name : "",
    url: typeof payload.url === "string" ? payload.url : undefined,
  }
}

const en = {
  subject: "You have been invited to the store admin",
  html:
    "<p>Hello {{ name }},</p><p>You have been invited to manage the store.</p>" +
    '{{#if url}}<p><a href="{{ url }}">Accept the invite and set your password</a></p>{{/if}}' +
    "<p>The link works once and expires in seven days.</p>",
  text:
    "Hello {{ name }},\nYou have been invited to manage the store.\n" +
    "{{#if url}}Accept the invite and set your password: {{ url }}\n{{/if}}" +
    "The link works once and expires in seven days.\n",
}

const tr = {
  subject: "Mağaza yönetimine davet edildiniz",
  html:
    "<p>Merhaba {{ name }},</p><p>Mağazayı yönetmeniz için davet edildiniz.</p>" +
    '{{#if url}}<p><a href="{{ url }}">Daveti kabul edip parolanızı belirleyin</a></p>{{/if}}' +
    "<p>Bağlantı bir kez kullanılabilir ve yedi gün sonra geçersiz olur.</p>",
  text:
    "Merhaba {{ name }},\nMağazayı yönetmeniz için davet edildiniz.\n" +
    "{{#if url}}Daveti kabul edip parolanızı belirleyin: {{ url }}\n{{/if}}" +
    "Bağlantı bir kez kullanılabilir ve yedi gün sonra geçersiz olur.\n",
}

/** Data used by admin previews and test sends; satisfies `adminInviteDataSchema`. */
export const adminInviteSample: AdminInviteData = {
  email: "ada@example.com",
  name: "Ada",
  url: "https://example.com/admin/invite#token=sample",
}

export const adminInviteType = {
  code: "admin_invite",
  channels: ["email"] as const,
  dataSchema: adminInviteDataSchema,
  defaultTemplates: { en, tr },
  sample: adminInviteSample,
} satisfies NotificationTypeDefinition
