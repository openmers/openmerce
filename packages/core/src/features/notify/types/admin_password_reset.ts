// `admin_password_reset` notification (08-kimlik-dogrulama §2): the reset link carries a one-time
// secret in its fragment. It travels only in the outbox payload and the rendered message; it is
// never written to `notification_log`, and the payload is scrubbed once the row is sent or dead.
// The payload has the same fields as an invite, so the invite data schema and builder are reused.
import { type AdminInviteData, adminInviteDataSchema } from "./admin_invite"
import type { NotificationTypeDefinition } from "./registry"

const en = {
  subject: "Reset your store admin password",
  html:
    "<p>Hello {{ name }},</p><p>We received a request to reset your store admin password.</p>" +
    '{{#if url}}<p><a href="{{ url }}">Choose a new password</a></p>{{/if}}' +
    "<p>The link works once and expires in one hour. If you did not request this, you can ignore this e-mail.</p>",
  text:
    "Hello {{ name }},\nWe received a request to reset your store admin password.\n" +
    "{{#if url}}Choose a new password: {{ url }}\n{{/if}}" +
    "The link works once and expires in one hour. If you did not request this, you can ignore this e-mail.\n",
}

const tr = {
  subject: "Mağaza yönetimi parolanızı sıfırlayın",
  html:
    "<p>Merhaba {{ name }},</p><p>Mağaza yönetimi parolanız için sıfırlama isteği aldık.</p>" +
    '{{#if url}}<p><a href="{{ url }}">Yeni parola belirleyin</a></p>{{/if}}' +
    "<p>Bağlantı bir kez kullanılabilir ve bir saat sonra geçersiz olur. Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.</p>",
  text:
    "Merhaba {{ name }},\nMağaza yönetimi parolanız için sıfırlama isteği aldık.\n" +
    "{{#if url}}Yeni parola belirleyin: {{ url }}\n{{/if}}" +
    "Bağlantı bir kez kullanılabilir ve bir saat sonra geçersiz olur. Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.\n",
}

/** Data used by admin previews and test sends; satisfies `adminInviteDataSchema`. */
export const adminPasswordResetSample: AdminInviteData = {
  email: "ada@example.com",
  name: "Ada",
  url: "https://example.com/admin/reset-password#token=sample",
}

export const adminPasswordResetType = {
  code: "admin_password_reset",
  channels: ["email"] as const,
  dataSchema: adminInviteDataSchema,
  defaultTemplates: { en, tr },
  sample: adminPasswordResetSample,
} satisfies NotificationTypeDefinition
