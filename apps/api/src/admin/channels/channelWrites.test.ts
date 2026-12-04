import {
  createChannelRegistry,
  createDefaultChannel,
  insertChannel,
  loadChannels,
} from "@openmers/core"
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

/** Real SQLite + migrations, set up owner session; `rpc` can target another Host. */
async function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  await createDefaultChannel(platform, { publicId: "chn_main", code: "main", domain: HOST }, NOW)
  await insertChannel(
    platform,
    {
      publicId: "chn_b2b",
      code: "b2b",
      defaultCurrency: "EUR",
      currencies: ["EUR"],
      langs: ["en"],
    },
    NOW,
  )
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const raw = (path: string, input: unknown, cookie = "", host = HOST) =>
    app.request(`http://${host}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", host, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ json: input }),
    })
  expect((await raw("setup/create", OWNER)).status).toBe(200)
  const cookie = cookieOf(await raw("auth/login", { email: OWNER.email, password: OWNER.password }))
  const rpc = async (path: string, input: unknown, host = HOST) => {
    const res = await raw(path, input, cookie, host)
    return { status: res.status, body: (await res.json()) as { json: Record<string, unknown> } }
  }
  return { sqlite, raw, rpc }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

const settings = {
  id: "chn_main",
  defaultCurrency: "EUR",
  currencies: ["EUR", "USD"],
  defaultLang: "de",
  langs: ["de", "en"],
  timezone: "Europe/Berlin",
}

describe("admin.channels writes", () => {
  it("update round-trips through get; a stale version is CONFLICT", async () => {
    const h = await harness()
    const before = await h.rpc("channels/get", { id: "chn_main" })
    expect(before.body.json).toMatchObject({ id: "chn_main", isDefault: true })
    const version = before.body.json.version as number

    const saved = await h.rpc("channels/update", { ...settings, version })
    expect(saved).toMatchObject({ status: 200, body: { json: { version: version + 1 } } })
    const after = await h.rpc("channels/get", { id: "chn_main" })
    expect(after.body.json).toMatchObject({ ...settings, version: version + 1 })

    const stale = await h.rpc("channels/update", { ...settings, version })
    expect(stale.status).toBe(409)
    expect(stale.body.json.code).toBe("CONFLICT")

    const invalid = await h.rpc("channels/update", { ...settings, currencies: ["USD"], version })
    expect(invalid.status).toBe(400)
    expect((await h.rpc("channels/get", { id: "chn_none" })).status).toBe(404)
  })

  it("added domain is served on the next request; duplicates are CONFLICT", async () => {
    const h = await harness()
    expect((await h.rpc("channels/list", {}, "new.test")).status).toBe(404)
    expect(
      (await h.rpc("channels/domains/add", { id: "chn_main", domain: "NEW.test" })).status,
    ).toBe(200)
    expect((await h.rpc("channels/list", {}, "new.test")).status).toBe(200)

    const dup = await h.rpc("channels/domains/add", { id: "chn_b2b", domain: "new.test" })
    expect(dup.status).toBe(409)
    expect(dup.body.json.code).toBe("CONFLICT")

    // First domain of a channel becomes its primary.
    await h.rpc("channels/domains/add", { id: "chn_b2b", domain: "b2b.test" })
    const b2b = await h.rpc("channels/get", { id: "chn_b2b" })
    expect(b2b.body.json.domains).toEqual([
      { domain: "b2b.test", isPrimary: true, secondaryMode: null, defaultLang: null },
    ])
  })

  it("never removes the request's host or a primary still needed; setPrimary swaps", async () => {
    const h = await harness()
    const lockedCode = async (domain: string, host = HOST) => {
      const res = await h.rpc("channels/domains/remove", { id: "chn_main", domain }, host)
      return [res.status, res.body.json.code]
    }
    // Last domain of the default channel, and the host of this request.
    expect(await lockedCode(HOST)).toEqual([409, "DOMAIN_LOCKED"])

    await h.rpc("channels/domains/add", { id: "chn_main", domain: "other.test" })
    expect(await lockedCode("other.test", "other.test")).toEqual([409, "DOMAIN_LOCKED"])
    expect(await lockedCode(HOST, "other.test")).toEqual([409, "DOMAIN_LOCKED"])

    const swap = await h.rpc("channels/domains/setPrimary", {
      id: "chn_main",
      domain: "other.test",
    })
    expect(swap.status).toBe(200)
    expect(
      (await h.rpc("channels/domains/remove", { id: "chn_main", domain: HOST }, "other.test"))
        .status,
    ).toBe(200)
    expect((await h.rpc("channels/list", {})).status).toBe(404)
    expect(
      (
        await h.rpc(
          "channels/domains/remove",
          { id: "chn_main", domain: "gone.test" },
          "other.test",
        )
      ).status,
    ).toBe(404)
  })

  it("writes answer 403 without channels:write", async () => {
    const h = await harness()
    const w = h.sqlite.write
    const id = w
      .prepare(
        `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES ('adm_norole00001', 'N', 'n@example.com', 'active', ?, ?)`,
      )
      .run(NOW, NOW).lastInsertRowid
    w.prepare(
      `INSERT INTO admin_accounts (admin_user_id, provider_id, account_id, password, created_at, updated_at)
       VALUES (?, 'credential', ?, ?, ?, ?)`,
    ).run(id, String(id), await hashPassword("norole-password-1"), NOW, NOW)
    const cookie = cookieOf(
      await h.raw("auth/login", { email: "n@example.com", password: "norole-password-1" }),
    )
    const res = await h.raw("channels/domains/add", { id: "chn_main", domain: "x.test" }, cookie)
    expect(res.status).toBe(403)
    expect((await h.raw("channels/update", { ...settings, version: 0 }, cookie)).status).toBe(403)
  })
})
