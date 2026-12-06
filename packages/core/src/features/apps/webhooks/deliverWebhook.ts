import { appInstallations } from "@openmers/db"
import { eq, sql } from "drizzle-orm"
import type { JobContext, JobHandler, OutboxJob } from "../../../jobs/types"
import type { AtomicStatement, Db, Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { useSecret } from "../../secrets"
import { assertPublicHttps, type HostResolver } from "./assertPublicHttps"
import { webhookSecretRef } from "./secret"
import { EVENT_HEADER, EVENT_ID_HEADER, SIGNATURE_HEADER, signPayload } from "./signPayload"
import { webhookUrlsForTopic } from "./subscriptionIndex"

/** Retry schedule is the outbox's: `min(2^n · 30 s, 1 h)`, `dead` after 10 attempts (`OUTBOX_LIMITS`). */

/** Validated addresses for one delivery; the Node path pins the connection to them. */
export type WebhookResolution = { addresses: readonly string[] }

export type WebhookFetch = (
  url: string,
  init: RequestInit,
  resolution?: WebhookResolution,
) => Promise<Response>

export type WebhookDeliveryOptions = {
  /** Tests inject a fake; the Node worker passes the pinned fetch, the default is the global one. */
  fetch?: WebhookFetch
  /** DNS check at delivery; omitted = syntax check only. */
  resolve?: HostResolver
  /** `OPENMERS_WEBHOOK_ALLOW_PRIVATE=1`: local dev/tests only. */
  allowPrivate?: boolean
  timeoutMs?: number
  /** Consecutive failures that suspend the installation's subscriptions (brief: 20). */
  suspendAfter?: number
}

const DEFAULT_TIMEOUT_MS = 10_000
export const SUSPEND_AFTER_FAILURES = 20

type ActiveApp = typeof appInstallations.$inferSelect

function failureStatements(
  db: Db,
  app: ActiveApp,
  now: number,
  threshold: number,
): AtomicStatement[] {
  const bump = db
    .update(appInstallations)
    .set({
      consecutiveFailures: sql`${appInstallations.consecutiveFailures} + 1`,
      webhooksSuspendedAt: sql`CASE WHEN ${appInstallations.consecutiveFailures} + 1 >= ${threshold}
        THEN coalesce(${appInstallations.webhooksSuspendedAt}, ${now})
        ELSE ${appInstallations.webhooksSuspendedAt} END`,
      updatedAt: now,
    })
    .where(eq(appInstallations.id, app.id))
    .toSQL()
  // The guard reads the row after the UPDATE above, so the audit is written only on the suspending failure.
  const guard = sql`EXISTS (SELECT 1 FROM ${appInstallations}
    WHERE ${appInstallations.id} = ${app.id}
      AND ${appInstallations.consecutiveFailures} >= ${threshold}
      AND ${appInstallations.webhooksSuspendedAt} = ${now})`
  const audit = auditStatement(
    db,
    {
      actor: { type: "system" },
      action: "apps:webhooks_suspended",
      entityType: "app_installation",
      entityPublicId: app.publicId,
      after: { consecutiveFailures: threshold, suspendedAt: now },
    },
    now,
    guard,
  )
  return [bump, audit]
}

function successStatement(db: Db, id: number, now: number): AtomicStatement {
  return db
    .update(appInstallations)
    .set({ consecutiveFailures: 0, updatedAt: now })
    .where(eq(appInstallations.id, id))
    .toSQL()
}

async function loadActiveApp(p: Pick<Platform, "db">, job: OutboxJob): Promise<ActiveApp> {
  if (job.appInstallationId === null) throw new Error("webhook job has no installation")
  const [app] = await p.db
    .select()
    .from(appInstallations)
    .where(eq(appInstallations.id, job.appInstallationId))
    .limit(1)
  if (app?.status !== "active") throw new Error("webhook installation is not active")
  return app
}

async function postWebhook(
  p: Platform,
  job: OutboxJob,
  app: ActiveApp,
  ctx: JobContext,
  options: WebhookDeliveryOptions,
): Promise<void> {
  const url = webhookUrlsForTopic(app.manifest, job.topic)[0]
  if (!url) throw new Error("no webhook subscription for this event")
  const target = await assertPublicHttps(url, {
    allowPrivate: options.allowPrivate,
    resolve: options.resolve,
  })
  const body = JSON.stringify(job.payload)
  const secret = await useSecret(p, webhookSecretRef(app.id), (value) => value)
  const signed = await signPayload(secret, body, ctx.now)
  const fetcher: WebhookFetch = options.fetch ?? ((input, init) => fetch(input, init))

  const signal =
    typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
      : undefined
  const response = await fetcher(
    target.url.toString(),
    {
      method: "POST",
      // 3xx is a failure, never followed (SSRF): the redirect target was not checked.
      redirect: "manual",
      signal,
      headers: {
        "content-type": "application/json",
        [EVENT_HEADER]: job.topic,
        [EVENT_ID_HEADER]: job.publicId,
        [SIGNATURE_HEADER]: signed.header,
      },
      body,
    },
    // The checked addresses travel with the request so a Node fetch can pin the connection to
    // one of them; a fake in tests and the Worker (no pinning hook) ignore this argument.
    { addresses: target.addresses },
  )
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`webhook delivery failed: HTTP ${response.status}`)
  }
}

/**
 * Outbox `webhook` handler: load installation + vault secret, sign, POST with a 10 s timeout.
 * Success resets `consecutive_failures`; a failure throws so the dispatcher applies the outbox backoff,
 * and the counter is bumped here; the 20th consecutive failure suspends the installation (audit row).
 */
export function createDeliverWebhook(options: WebhookDeliveryOptions = {}): JobHandler {
  const threshold = options.suspendAfter ?? SUSPEND_AFTER_FAILURES
  return async (job, ctx) => {
    const p = ctx.platform
    const app = await loadActiveApp(p, job)
    if (app.webhooksSuspendedAt !== null) throw new Error("webhook subscriptions are suspended")
    try {
      await postWebhook(p, job, app, ctx, options)
    } catch (error) {
      await p.atomic(failureStatements(p.db, app, ctx.now, threshold))
      throw error
    }
    await p.atomic([successStatement(p.db, app.id, ctx.now)])
  }
}
