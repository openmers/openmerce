import { appInstallations, auditLog, outbox } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import {
  createDeliverWebhook,
  defineHandlers,
  enqueueWebhookStatements,
  installPrivateApp,
  requeueDead,
  runOutboxOnce,
  verifySignature,
  type WebhookFetch,
} from "../../../packages/core/src"
import { testPlatform } from "./helpers"

// The test body runs on real SQLite; only the network is fake (04-genisletme/03 §7).
const NOW = 1_700_000_000_000
const ADMIN_ID = 1
const HOOK = "https://app.example/hooks"
const PUBLIC_RESOLVE = async () => ["93.184.216.34"]

type Platform = ReturnType<typeof testPlatform>

async function install(p: Platform, withWebhook: boolean) {
  const result = await installPrivateApp(
    p,
    {
      name: "Loyalty",
      permissions: [],
      installedByAdminId: ADMIN_ID,
      webhooks: withWebhook ? [{ topic: "order.placed", url: HOOK }] : [],
    },
    NOW,
  )
  expect(result.webhookSecret).toMatch(/^whsec_/)
  return result
}

async function enqueue(p: Platform, topic = "order.placed") {
  const statements = await enqueueWebhookStatements(p, {
    topic,
    payload: { order: "ord_test01" },
    now: NOW,
  })
  if (statements.length > 0) await p.atomic(statements)
  return statements.length
}

function fakeFetch(status: number) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchImpl: WebhookFetch = async (url, init) => {
    calls.push({ url, init })
    return new Response(status === 204 ? null : "{}", { status })
  }
  return { calls, fetchImpl }
}

function handler(fetchImpl: WebhookFetch) {
  return defineHandlers({
    webhook: createDeliverWebhook({
      fetch: fetchImpl,
      resolve: PUBLIC_RESOLVE,
      allowPrivate: false,
      timeoutMs: 1_000,
    }),
  })
}

function job(appInstallationId: number) {
  return {
    id: 1,
    publicId: "evt_test000001",
    kind: "webhook" as const,
    topic: "order.placed",
    payload: { order: "ord_test01" },
    appInstallationId,
    attempts: 0,
  }
}

async function appRow(p: Platform, publicId: string) {
  const [row] = await p.db
    .select()
    .from(appInstallations)
    .where(eq(appInstallations.publicId, publicId))
  if (!row) throw new Error("no app")
  return row
}

describeOnTargets("webhook delivery", (getDb) => {
  function platform() {
    const conn = getDb()
    conn
      .prepare(
        `INSERT INTO admin_users (id, public_id, name, email, status, created_at, updated_at)
         VALUES (?, 'adm_wh_test01', 'Admin', 'admin@example.com', 'active', ?, ?)`,
      )
      .run(ADMIN_ID, NOW, NOW)
    // Webhook secrets need an awake vault.
    return { ...testPlatform(conn), secrets: { kek: "test-kek" } }
  }

  it("writes no outbox row when nothing is subscribed", async () => {
    const p = platform()
    await install(p, false)
    expect(await enqueue(p)).toBe(0)
    expect(await p.db.select().from(outbox)).toHaveLength(0)
  })

  it("delivers one signed row per subscriber", async () => {
    const p = platform()
    const { app, webhookSecret } = await install(p, true)
    expect(await enqueue(p)).toBe(1)

    const { calls, fetchImpl } = fakeFetch(200)
    const counters = await runOutboxOnce(p, handler(fetchImpl), { now: NOW })
    expect(counters).toMatchObject({ claimed: 1, sent: 1 })

    const call = calls[0]
    if (!call || !webhookSecret) throw new Error("no delivery")
    const headers = call.init.headers as Record<string, string>
    const body = String(call.init.body)
    expect(call.url).toBe(HOOK)
    expect(headers["X-OpenMers-Event"]).toBe("order.placed")
    expect(headers["X-OpenMers-Event-Id"]).toMatch(/^evt_/)
    expect(
      await verifySignature(headers["X-OpenMers-Signature"] ?? "", body, webhookSecret, NOW),
    ).toBe(true)

    const [row] = await p.db.select().from(outbox)
    expect(row?.status).toBe("sent")
    expect((await appRow(p, app.publicId)).consecutiveFailures).toBe(0)
  })

  it("fails with the outbox backoff and bumps the counter on 500", async () => {
    const p = platform()
    const { app } = await install(p, true)
    await enqueue(p)
    const { fetchImpl } = fakeFetch(500)
    const counters = await runOutboxOnce(p, handler(fetchImpl), { now: NOW })
    expect(counters.failed).toBe(1)

    const [row] = await p.db.select().from(outbox)
    expect(row?.status).toBe("failed")
    expect(row?.nextAttemptAt).toBe(NOW + 60_000)
    expect(row?.lastError).toContain("HTTP 500")
    expect((await appRow(p, app.publicId)).consecutiveFailures).toBe(1)
  })

  it("treats a redirect as a failure", async () => {
    const p = platform()
    await install(p, true)
    await enqueue(p)
    const { fetchImpl } = fakeFetch(302)
    expect(await runOutboxOnce(p, handler(fetchImpl), { now: NOW })).toMatchObject({ failed: 1 })
    const [row] = await p.db.select().from(outbox)
    expect(row?.status).toBe("failed")
  })

  it("resets the failure counter on 2xx", async () => {
    const p = platform()
    const { app } = await install(p, true)
    await p.atomic([
      p.db
        .update(appInstallations)
        .set({ consecutiveFailures: 5 })
        .where(eq(appInstallations.id, app.id))
        .toSQL(),
    ])
    await enqueue(p)
    const { fetchImpl } = fakeFetch(204)
    await runOutboxOnce(p, handler(fetchImpl), { now: NOW })
    expect((await appRow(p, app.publicId)).consecutiveFailures).toBe(0)
  })

  it("suspends after 20 consecutive failures and stops enqueueing", async () => {
    const p = platform()
    const { app } = await install(p, true)
    const deliver = createDeliverWebhook({
      fetch: fakeFetch(500).fetchImpl,
      resolve: PUBLIC_RESOLVE,
    })
    const ctx = { platform: p, now: NOW }
    for (let i = 0; i < 20; i += 1) {
      await expect(deliver(job(app.id), ctx)).rejects.toThrow("HTTP 500")
    }
    const suspended = await appRow(p, app.publicId)
    expect(suspended.consecutiveFailures).toBe(20)
    expect(suspended.webhooksSuspendedAt).toBe(NOW)

    const audits = await p.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "apps:webhooks_suspended"))
    expect(audits).toHaveLength(1)
    expect(await enqueue(p, "order.placed")).toBe(0)
  })

  it("requeues a dead row to pending with attempts 0", async () => {
    const p = platform()
    await install(p, true)
    await enqueue(p)
    await p.atomic([p.db.update(outbox).set({ status: "dead", attempts: 10 }).toSQL()])
    const [dead] = await p.db.select().from(outbox)
    if (!dead) throw new Error("no row")
    expect(await requeueDead(p, dead.publicId, NOW + 1)).toBe(true)
    const [row] = await p.db.select().from(outbox)
    expect(row).toMatchObject({ status: "pending", attempts: 0, lastError: null })
  })
})
