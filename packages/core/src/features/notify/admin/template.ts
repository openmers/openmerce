// Shared template rules for the admin notification screen: load the effective (stored or built-in)
// template, render it with the type's sample data, and reject a template that cannot render.
import { notificationTemplates } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { Db } from "../../../platform"
import { renderTemplate, TemplateError } from "../template/engine"
import { layoutForChannel } from "../template/layout"
import {
  defaultTemplates,
  type NotificationLang,
  type NotificationTypeDefinition,
  notificationType,
} from "../types"
import { NotificationAdminError } from "./errors"

export const SUBJECT_MAX = 200
export const HTML_MAX = 20000

export type TemplateTarget = {
  type: string
  lang: NotificationLang
}

export type Rendered = { subject: string; html: string; text: string }

export function requireType(code: string): NotificationTypeDefinition {
  const definition = notificationType(code)
  if (!definition) throw new NotificationAdminError("NOT_FOUND", "unknown notification type")
  return definition
}

/** The type's sample data, validated once per call against its schema. */
export function sampleData(definition: NotificationTypeDefinition): unknown {
  return definition.dataSchema.parse(definition.sample)
}

export function assertSubject(subject: string): void {
  if (/[\r\n]/.test(subject)) {
    throw new NotificationAdminError("BAD_REQUEST", "subject must not contain line breaks")
  }
}

export function assertLengths(subject: string, html: string): void {
  if (subject.length > SUBJECT_MAX) {
    throw new NotificationAdminError("BAD_REQUEST", `subject is too long (max ${SUBJECT_MAX})`)
  }
  if (html.length > HTML_MAX) {
    throw new NotificationAdminError("BAD_REQUEST", `html is too long (max ${HTML_MAX})`)
  }
}

function render(
  definition: NotificationTypeDefinition,
  lang: NotificationLang,
  subject: string,
  html: string,
): Rendered {
  const data = sampleData(definition)
  try {
    return {
      subject: renderTemplate(subject, data, "text"),
      html: renderTemplate(html, data, "html"),
      text: renderTemplate(defaultTemplates(definition, lang).text, data, "text"),
    }
  } catch (error) {
    if (error instanceof TemplateError) {
      throw new NotificationAdminError("BAD_REQUEST", `template does not render: ${error.message}`)
    }
    throw error
  }
}

/** Render a subject/html pair against the type's sample; a bad template is a `BAD_REQUEST`. */
export function renderPair(
  definition: NotificationTypeDefinition,
  lang: NotificationLang,
  subject: string,
  html: string,
): Rendered {
  assertSubject(subject)
  return render(definition, lang, subject, html)
}

export type StoredTemplate = { subject: string | null; body: string }

export async function loadStoredTemplate(
  db: Pick<Db, "select">,
  target: TemplateTarget & { channelId: number },
): Promise<StoredTemplate | undefined> {
  const [row] = await db
    .select({ subject: notificationTemplates.subject, body: notificationTemplates.body })
    .from(notificationTemplates)
    .where(
      and(
        eq(notificationTemplates.type, target.type),
        eq(notificationTemplates.channel, "email"),
        eq(notificationTemplates.salesChannelId, target.channelId),
        eq(notificationTemplates.lang, target.lang),
      ),
    )
    .limit(1)
  return row
}

export type EffectiveTemplate = {
  subject: string
  html: string
  defaultSubject: string
  defaultHtml: string
  customized: boolean
}

/** Stored row wins when present; the built-in default is the fallback (same rule as delivery). */
export async function effectiveTemplate(
  db: Pick<Db, "select">,
  target: TemplateTarget & { channelId: number },
): Promise<EffectiveTemplate> {
  const definition = requireType(target.type)
  const fallback = defaultTemplates(definition, target.lang)
  const stored = await loadStoredTemplate(db, target)
  return {
    subject: stored?.subject ? stored.subject : fallback.subject,
    html: stored && stored.body.length > 0 ? stored.body : fallback.html,
    defaultSubject: fallback.subject,
    defaultHtml: fallback.html,
    customized: Boolean(stored && (stored.subject !== null || stored.body.length > 0)),
  }
}

/** Preview/test-send: an unsaved override replaces the effective part; nothing is persisted. */
export async function renderPreview(
  db: Pick<Db, "select">,
  input: TemplateTarget & { channelId: number; subject?: string; html?: string },
): Promise<Rendered> {
  const effective = await effectiveTemplate(db, input)
  const subject = input.subject ?? effective.subject
  const html = input.html ?? effective.html
  const definition = requireType(input.type)
  const rendered = renderPair(definition, input.lang, subject, html)
  return { ...rendered, html: await layoutForChannel(db, input.channelId, rendered.html) }
}
