import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"

const NOW = 1_700_000_000_000
const HOST = "shop.test"
const SECRET = "test-auth-secret-0123456789abcdef0123"
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const post = (path: string, input: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input ?? {}),
    })
  const client = (cookie?: string) => rpcTestClient(app, HOST, cookie).admin.outbox
  const login = async (email = OWNER.email, password = OWNER.password) => {
    const res = await post("auth/login", { email, password })
    return res.headers
      .getSetCookie()
      .find((c) => c.startsWith("om_a="))
      ?.split(";")[0]
  }
  const deadRow = () =>
    sqlite.write
      .prepare(
        `INSERT INTO outbox (public_id, kind, event, payload, status, attempts, priority,
           next_attempt_at, last_error, created_at, updated_at)
         VALUES ('evt_dead000001', 'webhook', 'order.placed', '{"order":"ord_1"}', 'dead', 10, 0, ?, 'HTTP 500', ?, ?)`,
      )
      .run(NOW, NOW, NOW).lastInsertRowid
  const insertRow = (
    publicId: string,
    status: "pending" | "failed" | "dead",
    attempts = 0,
    nextAttemptAt = NOW,
    lastError: string | null = null,
  ) =>
    sqlite.write
      .prepare(
        `INSERT INTO outbox (public_id, kind, event, payload, status, attempts, priority,
           next_attempt_at, last_error, created_at, updated_at)
         VALUES (?, 'webhook', 'order.placed', '{"order":"ord_1"}', ?, ?, 0, ?, ?, ?, ?)`,
      )
      .run(publicId, status, attempts, nextAttemptAt, lastError, NOW, NOW).lastInsertRowid
  return { platform, sqlite, post, client, login, deadRow, insertRow }
}

type Page = {
  items: {
    id: string
    kind: string
    topic: string
    attempts: number
    lastError: string | null
    updatedAt: number
    status: string
    nextAttemptAt: number
  }[]
  nextCursor: string | null
}

describe("admin.outbox", () => {
  it("lists dead rows without payloads and requeues them", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const cookie = await h.login()
    h.deadRow()

    const list = await h.client(cookie).listDead.$post({ json: {} })
    expect(list.status).toBe(200)
    const body = (await list.json()) as Page
    expect(body.items).toEqual([
      {
        id: "evt_dead000001",
        kind: "webhook",
        topic: "order.placed",
        attempts: 10,
        lastError: "HTTP 500",
        updatedAt: NOW,
      },
    ])
    expect(JSON.stringify(body)).not.toContain("ord_1")

    const requeue = await h.client(cookie).requeue.$post({ json: { id: "evt_dead000001" } })
    expect(requeue.status).toBe(200)
    const row = h.sqlite.read.prepare(`SELECT status, attempts FROM outbox`).get() as {
      status: string
      attempts: number
    }
    expect(row).toEqual({ status: "pending", attempts: 0 })

    // Second click: nothing is dead anymore, so 404 and no second audit row.
    const again = await h.client(cookie).requeue.$post({ json: { id: "evt_dead000001" } })
    expect(again.status).toBe(404)
    const audits = h.sqlite.read
      .prepare(
        `SELECT entity_type, entity_public_id, before, after FROM audit_log WHERE action = 'outbox:requeue'`,
      )
      .all()
    expect(audits).toEqual([
      { entity_type: "outbox", entity_public_id: "evt_dead000001", before: null, after: null },
    ])
  })

  it("filters by status, pages newest first and never returns payloads", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const cookie = await h.login()
    h.insertRow("evt_pend000001", "pending")
    h.insertRow("evt_fail000001", "failed", 3, NOW + 60_000, "HTTP 500")
    h.insertRow("evt_dead000001", "dead", 10)
    h.insertRow("evt_dead000002", "dead", 10)
    const outbox = h.client(cookie)

    const first = await outbox.list.$post({ json: { status: "dead", limit: 1 } })
    expect(first.status).toBe(200)
    const firstBody = (await first.json()) as Page
    expect(firstBody.items.map((item) => item.id)).toEqual(["evt_dead000002"])
    expect(firstBody.items[0]).toMatchObject({ status: "dead", nextAttemptAt: NOW })
    expect(firstBody.nextCursor).not.toBeNull()
    expect(JSON.stringify(firstBody)).not.toContain("ord_1")

    const second = await outbox.list.$post({
      json: { status: "dead", limit: 1, cursor: firstBody.nextCursor as string },
    })
    const secondBody = (await second.json()) as Page
    expect(secondBody.items.map((item) => item.id)).toEqual(["evt_dead000001"])

    const pending = (await (
      await outbox.list.$post({ json: { status: "pending" } })
    ).json()) as Page
    expect(pending.items.map((item) => item.id)).toEqual(["evt_pend000001"])
    expect(pending.items[0]?.status).toBe("pending")

    const failed = (await (await outbox.list.$post({ json: { status: "failed" } })).json()) as Page
    expect(failed.items[0]).toMatchObject({
      status: "failed",
      nextAttemptAt: NOW + 60_000,
      lastError: "HTTP 500",
    })

    const defaulted = (await (await outbox.list.$post({ json: {} })).json()) as Page
    expect(defaulted.items.map((item) => item.id)).toEqual(["evt_dead000002", "evt_dead000001"])
  })

  it("answers 403 without the settings permissions", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    await h.login()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00002",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
      now: NOW,
    })
    const cookie = await h.login("n@example.com", "norole-password-1")
    h.deadRow()
    const outbox = h.client(cookie)
    expect((await outbox.list.$post({ json: {} })).status).toBe(403)
    expect((await outbox.listDead.$post({ json: {} })).status).toBe(403)
    expect((await outbox.requeue.$post({ json: { id: "evt_dead000001" } })).status).toBe(403)
  })
})
