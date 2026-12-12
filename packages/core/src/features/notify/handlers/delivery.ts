// Delivery consumer (15-bildirimler §6): one rendered message per `notify` row. Settings decide
// whether the type/channel is on, a stored template overrides the built-in default, and
// `notification_log` keeps one upserted row per outbox id. `sent` never sends again; a provider
// error is logged redacted and rethrown so the outbox retries.
import { customers, notificationLog, notificationSettings } from "@openmers/db"
import { and, eq, isNotNull } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import type { Platform } from "../../../platform"
import type { EmailProvider } from "../ports/email"
import {
  EXPORT_LINK_TTL_SECONDS,
  exportObjectKeyOf,
  notificationType,
  toNotificationLang,
} from "../types"
import { safeError, writeLog } from "./deliveryLog"
import { readMessage, renderMessage, resolveChannel } from "./message"
import { withOrderLink } from "./orderLink"
import { marketingFooter, type UnsubscribeTokenSigner } from "./unsubscribe"

const FALLBACK_FROM = "no-reply@localhost"

export type DeliveryOptions = {
  email?: EmailProvider
  from?: string
  /** Signs unsubscribe tokens; marketing types are not sent without it. */
  unsubscribe?: UnsubscribeTokenSigner
}

/**
 * `export_ready` carries only the object key; the short-lived link is signed here, at send time, so
 * it never lands in the outbox payload or the notification log.
 */
async function withExportLink(
  p: Pick<Platform, "storage">,
  type: string,
  data: unknown,
  now: number,
): Promise<unknown> {
  if (type !== "export_ready") return data
  const objectKey = exportObjectKeyOf(data)
  if (!objectKey) return data
  const url = await p.storage.signedUrl(objectKey, {
    method: "GET",
    expiresIn: EXPORT_LINK_TTL_SECONDS,
    now,
  })
  return { ...(data as Record<string, unknown>), url }
}

/** A hard-bounced customer address (`applyBounce`) gets no further mail; other recipients pass. */
async function isBounced(p: Pick<Platform, "db">, recipient: string): Promise<boolean> {
  // same normalization as customers.email_normalized; notify does not import the customers feature
  const normalized = recipient.normalize("NFC").trim().toLowerCase()
  const [row] = await p.db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.emailNormalized, normalized), isNotNull(customers.emailBouncedAt)))
    .limit(1)
  return row !== undefined
}

/** `notify.send` and `customer.password_reset` share this handler. */
export function createDeliveryHandler(options: DeliveryOptions = {}): JobHandler {
  return async (job, ctx) => {
    const message = readMessage(job.payload, job.topic)
    if (!message) return
    const definition = notificationType(message.type)
    if (!definition) return
    const p = ctx.platform

    const channel = await resolveChannel(p, message.salesChannelId)
    if (!channel) return

    const [existing] = await p.db
      .select({ status: notificationLog.status })
      .from(notificationLog)
      .where(eq(notificationLog.outboxPublicId, job.publicId))
      .limit(1)
    if (existing?.status === "sent") return

    const [setting] = await p.db
      .select({ enabled: notificationSettings.enabled })
      .from(notificationSettings)
      .where(
        and(
          eq(notificationSettings.salesChannelId, channel.id),
          eq(notificationSettings.type, message.type),
          eq(notificationSettings.channel, message.channel),
        ),
      )
      .limit(1)
    if (setting && !setting.enabled) return
    if (await isBounced(p, message.recipient)) return

    const log = {
      type: message.type,
      channel: message.channel,
      salesChannelId: channel.id,
      recipient: message.recipient,
      outboxPublicId: job.publicId,
      now: ctx.now,
    }
    const email = options.email
    if (!email) {
      await writeLog(p, { ...log, status: "skipped_no_provider", providerId: null, error: null })
      return
    }

    const parsed = definition.dataSchema.parse(message.data)
    const data = await withOrderLink(ctx, {
      type: message.type,
      salesChannelId: channel.id,
      data: parsed,
    })
    // The order's language wins; the channel default covers rows without one.
    const lang = typeof message.lang === "string" ? toNotificationLang(message.lang) : channel.lang
    const footer = definition.marketing
      ? await marketingFooter(p, {
          signer: options.unsubscribe,
          salesChannelId: channel.id,
          recipient: message.recipient,
          lang,
        })
      : null
    // Marketing mail without a working unsubscribe link is never sent.
    if (definition.marketing && !footer) return
    const rendered = await renderMessage(p, {
      type: message.type,
      lang,
      salesChannelId: channel.id,
      data: await withExportLink(p, message.type, data, ctx.now),
      ...(footer ? { footer } : {}),
    })
    let result: Awaited<ReturnType<typeof email.send>>
    try {
      result = await email.send({
        to: message.recipient,
        from: options.from ?? FALLBACK_FROM,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: job.publicId,
        ...(footer ? { headers: footer.headers } : {}),
      })
    } catch (error) {
      await writeLog(p, {
        ...log,
        status: "failed",
        providerId: null,
        error: safeError(error, message.secrets),
      })
      throw error
    }
    // The mail is out: a failed log write must not fail the job, or the retry would send it again.
    await writeLog(p, { ...log, status: "sent", providerId: result.providerId, error: null }).catch(
      () => {},
    )
  }
}
