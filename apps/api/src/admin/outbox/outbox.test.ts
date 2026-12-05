import { createChannelRegistry, createDefaultChannel, loadChannels } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { hashPassword } from "better-auth/crypto"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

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
      body: JSON.stringify({ json: input }),
    })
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
  return { platform, sqlite, post, login, deadRow }
}

describe("admin.outbox", () => {
  it("lists dead rows without payloads and requeues them", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const cookie = await h.login()
    h.deadRow()

    const list = await h.post("outbox/listDead", {}, cookie)
    expect(list.status).toBe(200)
    const body = (await list.json()) as {
      json: { items: { id: string; topic: string; attempts: number }[] }
    }
    expect(body.json.items).toEqual([
      {
        id: "evt_dead000001",
        kind: "webhook",
        topic: "order.placed",
        attempts: 10,
        lastError: "HTTP 500",
        updatedAt: NOW,
      },
    ])
    expect(JSON.stringify(body.json)).not.toContain("ord_1")

    const requeue = await h.post("outbox/requeue", { id: "evt_dead000001" }, cookie)
    expect(requeue.status).toBe(200)
    const row = h.sqlite.read.prepare(`SELECT status, attempts FROM outbox`).get() as {
      status: string
      attempts: number
    }
    expect(row).toEqual({ status: "pending", attempts: 0 })
  })

  it("answers 403 without the settings permissions", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    await h.login()
    const id = h.sqlite.write
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_norole00002', 'N', 'n@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid
    h.sqlite.write
      .prepare(
        `INSERT INTO admin_accounts (admin_user_id, provider_id, account_id, password, created_at, updated_at)
         VALUES (?, 'credential', ?, ?, ?, ?)`,
      )
      .run(id, String(id), await hashPassword("norole-password-1"), NOW, NOW)
    const cookie = await h.login("n@example.com", "norole-password-1")
    h.deadRow()
    expect((await h.post("outbox/listDead", {}, cookie)).status).toBe(403)
    expect((await h.post("outbox/requeue", { id: "evt_dead000001" }, cookie)).status).toBe(403)
  })
})
