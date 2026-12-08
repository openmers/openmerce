// Read side of the admin notification screen: the type × language matrix and one effective template.
import { notificationSettings, notificationTemplates } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { NOTIFICATION_TYPES, type NotificationLang, type NotificationTypeCode } from "../types"
import { type EffectiveTemplate, effectiveTemplate, requireType } from "./template"
import { variableNames } from "./variables"

export type NotificationAdminCtx = {
  platform: Pick<Platform, "db" | "atomic">
  channelId: number
  now: number
  actor: CtxActor
  requestId: string
}

export type NotificationListRow = {
  type: NotificationTypeCode
  lang: NotificationLang
  channel: "email"
  enabled: boolean
  templateStored: boolean
}

export type NotificationList = { emailConfigured: boolean; items: NotificationListRow[] }

const LANGS: readonly NotificationLang[] = ["en", "tr"]

/** Every type × language for the request channel, with settings and stored-template flags. */
export async function listNotifications(
  p: Pick<Platform, "db">,
  channelId: number,
  emailConfigured: boolean,
): Promise<NotificationList> {
  const [templates, settings] = await Promise.all([
    p.db
      .select({ type: notificationTemplates.type, lang: notificationTemplates.lang })
      .from(notificationTemplates)
      .where(eq(notificationTemplates.salesChannelId, channelId)),
    p.db
      .select({ type: notificationSettings.type, enabled: notificationSettings.enabled })
      .from(notificationSettings)
      .where(eq(notificationSettings.salesChannelId, channelId)),
  ])
  const stored = new Set(templates.map((row) => `${row.type}:${row.lang}`))
  const enabled = new Map(settings.map((row) => [row.type, row.enabled]))

  const items: NotificationListRow[] = []
  for (const definition of Object.values(NOTIFICATION_TYPES)) {
    for (const lang of LANGS) {
      for (const channel of definition.channels) {
        items.push({
          type: definition.code as NotificationTypeCode,
          lang,
          channel,
          enabled: enabled.get(definition.code) ?? true,
          templateStored: stored.has(`${definition.code}:${lang}`),
        })
      }
    }
  }
  return { emailConfigured, items }
}

export type TemplateView = {
  subject: string
  html: string
  default: { subject: string; html: string }
  customized: boolean
  variables: string[]
}

/** Effective subject/html, the built-in default, customization flag and sample variable names. */
export async function getTemplate(
  p: Pick<Platform, "db">,
  input: { type: string; lang: NotificationLang; channelId: number },
): Promise<TemplateView> {
  const definition = requireType(input.type)
  const effective: EffectiveTemplate = await effectiveTemplate(p.db, input)
  return {
    subject: effective.subject,
    html: effective.html,
    default: { subject: effective.defaultSubject, html: effective.defaultHtml },
    customized: effective.customized,
    variables: variableNames(definition.sample),
  }
}
