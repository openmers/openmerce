// Reads an outbox payload into a delivery message, resolves the sales channel/language and renders
// subject/html/text. A stored template overrides the built-in type; the plain-text part always comes
// from the built-in template because the stored row carries only an HTML body.
import { channels, notificationTemplates } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { Platform } from "../../../platform"
import {
  ADMIN_INVITE_EMAIL_EVENT,
  ADMIN_PASSWORD_RESET_EMAIL_EVENT,
  PASSWORD_RESET_EMAIL_EVENT,
} from "../../auth"
import { renderTemplate } from "../template/engine"
import { layoutForChannel } from "../template/layout"
import {
  buildAdminInviteData,
  buildPasswordResetData,
  defaultTemplates,
  type NotificationLang,
  notificationType,
  toNotificationLang,
} from "../types"

export type DeliveryMessage = {
  type: string
  channel: "email"
  recipient: string
  salesChannelId: number | null
  lang: unknown
  data: unknown
  /** Values that must never appear in the log: address, reset URL, token. */
  secrets: readonly string[]
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null
}

export function readMessage(
  payload: Record<string, unknown>,
  topic: string,
): DeliveryMessage | null {
  if (topic === ADMIN_INVITE_EMAIL_EVENT || topic === ADMIN_PASSWORD_RESET_EMAIL_EVENT) {
    const data = buildAdminInviteData(payload)
    if (data.email.length === 0) return null
    const token = typeof payload.token === "string" ? payload.token : ""
    return {
      type: topic === ADMIN_INVITE_EMAIL_EVENT ? "admin_invite" : "admin_password_reset",
      channel: "email",
      recipient: data.email,
      // Admin mail is not tied to a storefront; the default channel supplies layout and language.
      salesChannelId: null,
      lang: undefined,
      data,
      secrets: [data.email, token, data.url ?? ""],
    }
  }
  if (topic === PASSWORD_RESET_EMAIL_EVENT) {
    const data = buildPasswordResetData(payload)
    if (data.email.length === 0) return null
    const token = typeof payload.token === "string" ? payload.token : ""
    return {
      type: "password_reset",
      channel: "email",
      recipient: data.email,
      salesChannelId: asNumber(payload.salesChannelId),
      lang: payload.lang,
      data,
      secrets: [data.email, token, data.url ?? ""],
    }
  }

  const type = typeof payload.type === "string" ? payload.type : ""
  const recipient = typeof payload.recipient === "string" ? payload.recipient.trim() : ""
  if (type.length === 0 || recipient.length === 0) return null
  // Only e-mail has a provider port today.
  if (payload.channel !== "email") return null
  const secrets = [recipient]
  if (typeof payload.data === "object" && payload.data !== null) {
    const record = payload.data as Record<string, unknown>
    for (const key of ["email", "token", "url"]) {
      if (typeof record[key] === "string") secrets.push(record[key] as string)
    }
  }
  return {
    type,
    channel: "email",
    recipient,
    salesChannelId: asNumber(payload.salesChannelId),
    lang: payload.lang,
    data: payload.data,
    secrets,
  }
}

export type ResolvedChannel = { id: number; lang: NotificationLang }

/** Explicit sales channel, else the default one; a channel carries the fallback language. */
export async function resolveChannel(
  p: Pick<Platform, "db">,
  salesChannelId: number | null,
): Promise<ResolvedChannel | null> {
  if (salesChannelId !== null) {
    const [row] = await p.db
      .select({ id: channels.id, defaultLang: channels.defaultLang })
      .from(channels)
      .where(eq(channels.id, salesChannelId))
      .limit(1)
    return row ? { id: row.id, lang: toNotificationLang(row.defaultLang) } : null
  }
  const [preferred] = await p.db
    .select({ id: channels.id, defaultLang: channels.defaultLang })
    .from(channels)
    .where(eq(channels.isDefault, true))
    .limit(1)
  const row =
    preferred ??
    (
      await p.db
        .select({ id: channels.id, defaultLang: channels.defaultLang })
        .from(channels)
        .orderBy(channels.id)
        .limit(1)
    )[0]
  return row ? { id: row.id, lang: toNotificationLang(row.defaultLang) } : null
}

export type Rendered = { subject: string; html: string; text: string }

export async function renderMessage(
  p: Pick<Platform, "db">,
  input: {
    type: string
    lang: NotificationLang
    salesChannelId: number
    data: unknown
    /** Appended after the body (stored or built-in), so a stored template cannot drop it. */
    footer?: { html: string; text: string }
  },
): Promise<Rendered> {
  const definition = notificationType(input.type)
  if (!definition) throw new Error(`unknown notification type: ${input.type}`)
  const fallback = defaultTemplates(definition, input.lang)
  const [stored] = await p.db
    .select({ subject: notificationTemplates.subject, body: notificationTemplates.body })
    .from(notificationTemplates)
    .where(
      and(
        eq(notificationTemplates.type, input.type),
        eq(notificationTemplates.channel, "email"),
        eq(notificationTemplates.salesChannelId, input.salesChannelId),
        eq(notificationTemplates.lang, input.lang),
      ),
    )
    .limit(1)
  return {
    subject: stored?.subject
      ? renderTemplate(stored.subject, input.data, "text")
      : renderTemplate(fallback.subject, input.data, "text"),
    html: await layoutForChannel(
      p.db,
      input.salesChannelId,
      renderTemplate(stored?.body || fallback.html, input.data, "html") +
        (input.footer?.html ?? ""),
    ),
    text: renderTemplate(fallback.text, input.data, "text") + (input.footer?.text ?? ""),
  }
}
