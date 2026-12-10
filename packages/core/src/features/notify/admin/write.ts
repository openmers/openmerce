// Write side of the admin notification screen: template save/reset, type enablement and a test
// send. Every store change is audited in the same atomic unit, like other settings writes.
import { notificationSettings, notificationTemplates } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { safeError } from "../handlers/deliveryLog"
import type { EmailProvider } from "../ports/email"
import { auditActorOf } from "./auditActor"
import { NotificationAdminError } from "./errors"
import type { NotificationAdminCtx } from "./read"
import {
  assertLengths,
  loadStoredTemplate,
  renderPair,
  renderPreview,
  requireType,
  type TemplateTarget,
} from "./template"

export type SaveTemplateInput = TemplateTarget & { subject: string; html: string }

/** Validates against the sample before writing; an unrenderable or over-long template is refused. */
export async function saveTemplate(
  ctx: Pick<NotificationAdminCtx, "platform" | "channelId" | "now" | "actor" | "requestId">,
  input: SaveTemplateInput,
): Promise<void> {
  const definition = requireType(input.type)
  assertLengths(input.subject, input.html)
  renderPair(definition, input.lang, input.subject, input.html)

  const upsert = ctx.platform.db
    .insert(notificationTemplates)
    .values({
      type: input.type,
      channel: "email",
      salesChannelId: ctx.channelId,
      lang: input.lang,
      subject: input.subject,
      body: input.html,
      version: 0,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    })
    .onConflictDoUpdate({
      target: [
        notificationTemplates.type,
        notificationTemplates.channel,
        notificationTemplates.salesChannelId,
        notificationTemplates.lang,
      ],
      set: {
        subject: input.subject,
        body: input.html,
        version: sql`${notificationTemplates.version} + 1`,
        updatedAt: ctx.now,
      },
    })
    .toSQL()
  const audit = auditStatement(
    ctx.platform.db,
    {
      actor: auditActorOf(ctx.actor),
      action: "settings:write",
      entityType: "notification_template",
      entityPublicId: `${ctx.channelId}:${input.type}:email:${input.lang}`,
      channelId: ctx.channelId,
      requestId: ctx.requestId,
      after: { type: input.type, lang: input.lang, subject: input.subject, html: input.html },
    },
    ctx.now,
  )
  await ctx.platform.atomic([upsert, audit])
}

/** Drops the stored override so the built-in default applies again. */
export async function resetTemplate(
  ctx: Pick<NotificationAdminCtx, "platform" | "channelId" | "now" | "actor" | "requestId">,
  input: TemplateTarget,
): Promise<void> {
  requireType(input.type)
  const existing = await loadStoredTemplate(ctx.platform.db, { ...input, channelId: ctx.channelId })
  const remove = ctx.platform.db
    .delete(notificationTemplates)
    .where(
      and(
        eq(notificationTemplates.type, input.type),
        eq(notificationTemplates.channel, "email"),
        eq(notificationTemplates.salesChannelId, ctx.channelId),
        eq(notificationTemplates.lang, input.lang),
      ),
    )
    .toSQL()
  const audit = auditStatement(
    ctx.platform.db,
    {
      actor: auditActorOf(ctx.actor),
      action: "settings:write",
      entityType: "notification_template",
      entityPublicId: `${ctx.channelId}:${input.type}:email:${input.lang}`,
      channelId: ctx.channelId,
      requestId: ctx.requestId,
      before: existing ? { subject: existing.subject, html: existing.body } : undefined,
      after: null,
    },
    ctx.now,
  )
  await ctx.platform.atomic([remove, audit])
}

export type TestSendOptions = { email?: EmailProvider; from?: string; recipient: string }

export type TestSendResult = {
  status: "sent" | "skipped_no_provider" | "failed"
  error?: string
}

const FALLBACK_FROM = "no-reply@localhost"

/** Provider messages may echo the address or an SMTP URL; the result keeps neither. */
function redactSendError(error: unknown, recipient: string): string {
  return safeError(error, [recipient]).replace(/smtps?:\/\/\S+/gi, "[url]")
}

/** Renders like preview and sends only to the signed-in admin; never throws on provider failure. */
export async function sendTest(
  p: Pick<NotificationAdminCtx["platform"], "db">,
  input: TemplateTarget & { channelId: number; subject?: string; html?: string },
  options: TestSendOptions,
): Promise<TestSendResult> {
  const rendered = await renderPreview(p.db, input)
  const email = options.email
  if (!email) return { status: "skipped_no_provider" }
  try {
    await email.send({
      to: options.recipient,
      from: options.from ?? FALLBACK_FROM,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey: `test_${crypto.randomUUID()}`,
    })
    return { status: "sent" }
  } catch (error) {
    return { status: "failed", error: redactSendError(error, options.recipient) }
  }
}

/**
 * Enables/disables a type for the request channel; `password_reset`, `export_ready`,
 * `admin_invite` and `admin_password_reset` are always on.
 */
export async function setTypeEnabled(
  ctx: Pick<NotificationAdminCtx, "platform" | "channelId" | "now" | "actor" | "requestId">,
  input: { type: string; enabled: boolean },
): Promise<void> {
  requireType(input.type)
  if (
    (input.type === "password_reset" ||
      input.type === "export_ready" ||
      input.type === "admin_invite" ||
      input.type === "admin_password_reset") &&
    !input.enabled
  ) {
    throw new NotificationAdminError("BAD_REQUEST", `${input.type} cannot be disabled`)
  }
  const enabled = input.enabled
  const upsert = ctx.platform.db
    .insert(notificationSettings)
    .values({
      salesChannelId: ctx.channelId,
      type: input.type,
      channel: "email",
      enabled,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    })
    .onConflictDoUpdate({
      target: [
        notificationSettings.salesChannelId,
        notificationSettings.type,
        notificationSettings.channel,
      ],
      set: { enabled, updatedAt: ctx.now },
    })
    .toSQL()
  const audit = auditStatement(
    ctx.platform.db,
    {
      actor: auditActorOf(ctx.actor),
      action: "settings:write",
      entityType: "notification_setting",
      entityPublicId: `${ctx.channelId}:${input.type}:email`,
      channelId: ctx.channelId,
      requestId: ctx.requestId,
      after: { type: input.type, channel: "email", enabled },
    },
    ctx.now,
  )
  await ctx.platform.atomic([upsert, audit])
}
