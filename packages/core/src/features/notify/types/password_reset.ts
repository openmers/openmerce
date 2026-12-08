// `password_reset` notification (15-bildirimler §2, 08-kimlik-dogrulama §2): the reset link is a
// one-time secret. It travels only in the outbox payload and the rendered message; it is never
// written to `notification_log`, and the payload is scrubbed once the row is sent or dead.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

export const passwordResetDataSchema = z.object({
  email: z.string(),
  url: z.string().optional(),
})

export type PasswordResetData = z.infer<typeof passwordResetDataSchema>

/** Snapshot from the `customer.password_reset` outbox payload. */
export function buildPasswordResetData(payload: Record<string, unknown>): PasswordResetData {
  return {
    email: typeof payload.email === "string" ? payload.email.trim() : "",
    url: typeof payload.url === "string" ? payload.url : undefined,
  }
}

const en = {
  subject: "Reset your password",
  html:
    "<p>We received a request to reset your password.</p>" +
    '{{#if url}}<p><a href="{{ url }}">Choose a new password</a></p>{{/if}}' +
    "<p>If you did not request this, you can ignore this e-mail.</p>",
  text:
    "We received a request to reset your password.\n" +
    "{{#if url}}Choose a new password: {{ url }}\n{{/if}}" +
    "If you did not request this, you can ignore this e-mail.\n",
}

const tr = {
  subject: "Parolanızı sıfırlayın",
  html:
    "<p>Parola sıfırlama isteğinizi aldık.</p>" +
    '{{#if url}}<p><a href="{{ url }}">Yeni parola belirleyin</a></p>{{/if}}' +
    "<p>Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.</p>",
  text:
    "Parola sıfırlama isteğinizi aldık.\n" +
    "{{#if url}}Yeni parola belirleyin: {{ url }}\n{{/if}}" +
    "Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.\n",
}

/** Data used by admin previews and test sends; satisfies `passwordResetDataSchema`. */
export const passwordResetSample: PasswordResetData = {
  email: "ada@example.com",
  url: "https://example.com/reset/sample",
}

export const passwordResetType = {
  code: "password_reset",
  channels: ["email"] as const,
  dataSchema: passwordResetDataSchema,
  defaultTemplates: { en, tr },
  sample: passwordResetSample,
} satisfies NotificationTypeDefinition
