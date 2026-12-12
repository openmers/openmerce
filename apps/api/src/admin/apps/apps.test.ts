import {
  appByToken,
  createChannelRegistry,
  createDefaultChannel,
  loadChannels,
  verifyAppSessionJwt,
} from "@openmers/core"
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

async function harness(options: { publicUrl?: string } = {}) {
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
  const app = createApp({
    platform,
    channels,
    now: () => NOW,
    authSecret: SECRET,
    ...(options.publicUrl ? { publicUrl: options.publicUrl } : {}),
  })
  const post = (path: string, input: unknown, cookie?: string) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input ?? {}),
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
    const apps = rpcTestClient(h.app, HOST, cookie).admin.apps
    const sessionApps = rpcTestClient(h.app, HOST, cookie, {
      host: "evil.test",
      "x-openmers-channel": "main",
    }).admin.apps

    const install = await apps.installPrivate.$post({
      json: { name: "Loyalty", permissions: ["orders:read"] },
    })
    expect(install.status).toBe(200)
    const installed = (await install.json()) as {
      app: { id: string; tokenPrefix: string; status: string }
      token: string
    }
    const { app, token } = installed
    expect(token).toMatch(/^oma_/)
    expect(app).toMatchObject({ status: "active", tokenPrefix: token.slice(0, 10) })

    const list = await apps.list.$post({ json: {} })
    expect(list.status).toBe(200)
    const listed = (await list.json()) as { items: Record<string, unknown>[] }
    expect(listed.items[0]).toMatchObject({ id: app.id, name: "Loyalty" })
    expect(JSON.stringify(listed)).not.toContain(token)

    const session = await sessionApps.sessionToken.$post({ json: { id: app.id } })
    expect(session.status).toBe(200)
    const sessionBody = (await session.json()) as {
      token: string
      expiresAt: number
    }
    const jwt = sessionBody.token
    await expect(
      verifyAppSessionJwt(h.platform, jwt, {
        audience: app.id,
        issuer: `https://${HOST}`,
        now: NOW,
      }),
    ).resolves.toMatchObject({ aud: app.id, iss: `https://${HOST}` })

    const uninstall = await apps.uninstall.$post({ json: { id: app.id } })
    expect(uninstall.status).toBe(200)
    expect(await appByToken(h.platform, token)).toBeNull()
  })

  it("binds iss to the configured public origin, not the Host header", async () => {
    const h = await harness({ publicUrl: "https://apps.example.com/" })
    const cookie = await h.login()
    const apps = rpcTestClient(h.app, HOST, cookie).admin.apps
    const sessionApps = rpcTestClient(h.app, HOST, cookie, {
      host: "evil.test",
      "x-openmers-channel": "main",
    }).admin.apps
    const install = await apps.installPrivate.$post({ json: { name: "Origin", permissions: [] } })
    expect(install.status).toBe(200)
    const installed = (await install.json()) as { app: { id: string } }

    const session = await sessionApps.sessionToken.$post({ json: { id: installed.app.id } })
    expect(session.status).toBe(200)
    const body = (await session.json()) as { token: string }
    await expect(
      verifyAppSessionJwt(h.platform, body.token, {
        audience: installed.app.id,
        issuer: "https://apps.example.com",
        now: NOW,
      }),
    ).resolves.toMatchObject({ aud: installed.app.id, iss: "https://apps.example.com" })
  })

  it("rejects oversize install input with 400", async () => {
    const h = await harness()
    const cookie = await h.login()
    const oversize = [
      { name: "x".repeat(101), permissions: [] },
      { name: "Big", permissions: Array.from({ length: 201 }, () => "orders:read") },
      { name: "Big", permissions: ["x".repeat(101)] },
      {
        name: "Big",
        permissions: [],
        webhooks: Array.from({ length: 21 }, () => ({
          topic: "order.created",
          url: "https://hooks.example.com/a",
        })),
      },
    ]
    for (const input of oversize) {
      expect((await h.post("apps/installPrivate", input, cookie)).status).toBe(400)
    }
    for (const path of ["apps/uninstall", "apps/sessionToken", "apps/resumeWebhooks"]) {
      for (const id of ["", "x".repeat(65)]) {
        expect((await h.post(path, { id }, cookie)).status).toBe(400)
      }
    }
  })

  it("answers 403 without apps:write", async () => {
    const h = await harness()
    await h.login()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00002",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
      now: NOW,
    })
    const login = await h.post("auth/login", {
      email: "n@example.com",
      password: "norole-password-1",
    })
    const apps = rpcTestClient(h.app, HOST, cookieOf(login)).admin.apps
    const res = await apps.installPrivate.$post({ json: { name: "No", permissions: [] } })
    expect(res.status).toBe(403)
  })

  it("needs apps:write on all channels and every requested permission", async () => {
    const h = await harness()
    const owner = await h.login()
    const installed = await h.post("apps/installPrivate", { name: "A", permissions: [] }, owner)
    const { id } = ((await installed.json()) as { app: { id: string } }).app
    const main = h.sqlite.write.prepare("SELECT id FROM channels WHERE public_id = 'chn_main'")
    const asAdmin = async (n: number, channelId: number | null) => {
      const email = `a${n}@example.com`
      const role = { code: `apps${n}`, permissions: ["apps:write"], channelId }
      const input = { publicId: `adm_apps0000${n}`, name: "A", email, now: NOW, role }
      await createAdminUser(h.sqlite.write, { ...input, password: "apps-password-123" })
      const login = await h.post("auth/login", { email, password: "apps-password-123" })
      return (path: string, body: unknown) => h.post(path, body, cookieOf(login))
    }
    const scoped = await asAdmin(1, (main.get() as { id: number }).id)
    expect((await scoped("apps/installPrivate", { name: "B", permissions: [] })).status).toBe(403)
    expect((await scoped("apps/uninstall", { id })).status).toBe(403)
    expect((await scoped("apps/resumeWebhooks", { id })).status).toBe(403)

    const global = await asAdmin(2, null)
    const wide = { name: "C", permissions: ["orders:read"] }
    expect((await global("apps/installPrivate", wide)).status).toBe(403)
    expect((await global("apps/installPrivate", { name: "D", permissions: [] })).status).toBe(200)
    expect((await global("apps/uninstall", { id })).status).toBe(200)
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
