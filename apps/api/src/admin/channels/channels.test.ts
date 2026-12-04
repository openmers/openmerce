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

/** Same pattern as `products.test.ts`: real SQLite + migrations, a default and a second channel. */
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
      publicId: "chn_wholesale",
      code: "wholesale",
      type: "b2b",
      defaultCurrency: "EUR",
      currencies: ["EUR", "USD"],
      defaultLang: "de",
      langs: ["de", "en"],
    },
    NOW,
  )
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const call = (path: string, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({}),
    })
  const post = (path: string, input: unknown) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ json: input }),
    })
  return { sqlite, call, post }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

describe("admin.channels.list", () => {
  it("lists every channel with its defaults for an admin with channels:read", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    const login = await h.post("auth/login", { email: OWNER.email, password: OWNER.password })
    const res = await h.call("channels/list", cookieOf(login))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      json: [
        {
          id: "chn_main",
          code: "main",
          defaultCurrency: "USD",
          defaultLang: "en",
          isDefault: true,
        },
        {
          id: "chn_wholesale",
          code: "wholesale",
          defaultCurrency: "EUR",
          defaultLang: "de",
          isDefault: false,
        },
      ],
    })
  })

  it("answers 401 without a session and 403 without the permission", async () => {
    const h = await harness()
    expect((await h.post("setup/create", OWNER)).status).toBe(200)
    expect((await h.call("channels/list")).status).toBe(401)

    // Second admin without a role: valid session, no `channels:read` permission.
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
    const login = await h.post("auth/login", {
      email: "n@example.com",
      password: "norole-password-1",
    })
    expect((await h.call("channels/list", cookieOf(login))).status).toBe(403)
  })
})
