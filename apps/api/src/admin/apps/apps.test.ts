import {
  appByToken,
  createChannelRegistry,
  createDefaultChannel,
  loadChannels,
  verifyAppSessionJwt,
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
  const login = async () => {
    expect((await post("setup/create", OWNER)).status).toBe(200)
    const res = await post("auth/login", { email: OWNER.email, password: OWNER.password })
    return cookieOf(res)
  }
  return { app, platform, sqlite, post, login }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

describe("admin.apps", () => {
  it("installs a private app, lists it without the token, then revokes it", async () => {
    const h = await harness()
    const cookie = await h.login()

    const install = await h.post(
      "apps/installPrivate",
      { name: "Loyalty", permissions: ["orders:read"] },
      cookie,
    )
    expect(install.status).toBe(200)
    const installed = (await install.json()) as {
      json: { app: { id: string; tokenPrefix: string; status: string }; token: string }
    }
    const { app, token } = installed.json
    expect(token).toMatch(/^oma_/)
    expect(app).toMatchObject({ status: "active", tokenPrefix: token.slice(0, 10) })

    const list = await h.post("apps/list", {}, cookie)
    expect(list.status).toBe(200)
    const listed = (await list.json()) as { json: { items: Record<string, unknown>[] } }
    expect(listed.json.items[0]).toMatchObject({ id: app.id, name: "Loyalty" })
    expect(JSON.stringify(listed.json)).not.toContain(token)

    const session = await h.post("apps/sessionToken", { id: app.id }, cookie)
    expect(session.status).toBe(200)
    const { json: sessionBody } = (await session.json()) as {
      json: { token: string; expiresAt: number }
    }
    const jwt = sessionBody.token
    await expect(
      verifyAppSessionJwt(h.platform, jwt, { audience: app.id, now: NOW }),
    ).resolves.toMatchObject({ aud: app.id, iss: `http://${HOST}` })

    const uninstall = await h.post("apps/uninstall", { id: app.id }, cookie)
    expect(uninstall.status).toBe(200)
    expect(await appByToken(h.platform, token)).toBeNull()
  })

  it("answers 403 without apps:write", async () => {
    const h = await harness()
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
    const login = await h.post("auth/login", {
      email: "n@example.com",
      password: "norole-password-1",
    })
    const res = await h.post(
      "apps/installPrivate",
      { name: "No", permissions: [] },
      cookieOf(login),
    )
    expect(res.status).toBe(403)
  })

  it("serves a public JWKS with a 5-minute cache", async () => {
    const h = await harness()
    const res = await h.app.request(`http://${HOST}/.well-known/jwks.json`)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("application/json")
    expect(res.headers.get("cache-control")).toContain("max-age=300")
    const body = (await res.json()) as { keys: { kid: string; kty: string }[] }
    expect(body.keys).toHaveLength(1)
    expect(body.keys[0]).toMatchObject({ kty: "EC" })
    expect(body.keys[0]?.kid).toBeTruthy()
  })
})
