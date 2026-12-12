import {
  CHANNEL_HEADER,
  createChannelRegistry,
  createDefaultChannel,
  loadChannels,
} from "@openmers/core"
import { createAdminUser, createChannel, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import apiPackage from "../../../package.json"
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

async function harness(over: { migrationFiles?: readonly string[] } = {}) {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  await createChannel(platform, { publicId: "chn_side", code: "side", isDefault: false }, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const appliedFiles = sqlite.read
    .prepare("SELECT name FROM d1_migrations ORDER BY id")
    .pluck()
    .all() as string[]
  const app = createApp({
    platform,
    channels,
    now: () => NOW,
    authSecret: SECRET,
    migrationFiles: over.migrationFiles ?? appliedFiles,
  })
  const post = (
    path: string,
    input?: unknown,
    cookie?: string,
    headers: Record<string, string> = {},
  ) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
      body: JSON.stringify(input ?? {}),
    })
  const login = async (email = OWNER.email, password = OWNER.password) => {
    const res = await post("auth/login", { email, password })
    return res.headers
      .getSetCookie()
      .find((c) => c.startsWith("om_a="))
      ?.split(";")[0]
  }
  const insertJob = (publicId: string, status: "pending" | "failed" | "dead" | "sent") =>
    sqlite.write
      .prepare(
        `INSERT INTO outbox (public_id, kind, payload, status, attempts, priority,
           next_attempt_at, created_at, updated_at)
         VALUES (?, 'event', '{}', ?, 0, 0, ?, ?, ?)`,
      )
      .run(publicId, status, NOW, NOW, NOW)
  const migrationNames = () =>
    sqlite.read.prepare("SELECT name FROM d1_migrations ORDER BY id").pluck().all() as string[]
  const client = (cookie?: string, headers: Record<string, string> = {}) =>
    rpcTestClient(app, HOST, cookie, headers).admin.system
  return { platform, sqlite, post, client, login, insertJob, migrationNames }
}

type StatusBody = {
  version: string
  migrations: {
    applied: number
    latest: string | null
    check: { status: "ok" | "pending" | "unknown"; pending: number }
  }
  outbox: { pending: number; failed: number; dead: number }
  time: number
}

const json = async (res: Response) => (await res.json()) as StatusBody

describe("admin.system.status", () => {
  it("returns version, migration bookkeeping and outbox counts per channel", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const cookie = await h.login()
    h.insertJob("evt_pend1", "pending")
    h.insertJob("evt_pend2", "pending")
    h.insertJob("evt_fail1", "failed")
    h.insertJob("evt_dead01", "dead")
    h.insertJob("evt_sent1", "sent")

    const main = await json(await h.client(cookie).status.$post({ json: {} }))
    expect(main.version).toBe(apiPackage.version)
    expect(main.time).toBe(NOW)
    const names = h.migrationNames()
    expect(main.migrations).toEqual({
      applied: names.length,
      latest: names.at(-1) ?? null,
      check: { status: "ok", pending: 0 },
    })
    expect(main.outbox).toEqual({ pending: 2, failed: 1, dead: 1 })

    const side = await json(
      await h.client(cookie, { [CHANNEL_HEADER]: "side" }).status.$post({ json: {} }),
    )
    expect(side.outbox).toEqual(main.outbox)

    const raw = JSON.stringify(main)
    expect(raw).not.toContain(HOST)
    expect(raw).not.toContain("http")
  })

  it("flags a known migration file that is not applied", async () => {
    const h = await harness({ migrationFiles: ["9999_pending.sql"] })
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const cookie = await h.login()

    const body = await json(await h.client(cookie).status.$post({ json: {} }))
    expect(body.migrations.check).toEqual({ status: "pending", pending: 1 })
  })

  it("answers 403 without audit:read", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    await h.login()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00004",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
    })
    const cookie = await h.login("n@example.com", "norole-password-1")
    expect((await h.client(cookie).status.$post({ json: {} })).status).toBe(403)
  })
})
