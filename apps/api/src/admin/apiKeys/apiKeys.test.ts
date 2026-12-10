import {
  createChannelRegistry,
  createDefaultChannel,
  insertChannel,
  loadChannels,
} from "@openmers/core"
import { createAdminUser, openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { WHOLESALE } from "../__testing__/twoChannels"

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
  await insertChannel(platform, WHOLESALE, NOW)
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({ platform, channels, now: () => NOW, authSecret: SECRET })
  const post = (path: string, input: unknown, headers: Record<string, string> = {}) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(input ?? {}),
    })
  const login = async (email: string, password: string) =>
    cookieOf(await post("auth/login", { email, password }))
  const loginOwner = async () => {
    expect((await post("setup/create", OWNER)).status).toBe(200)
    return login(OWNER.email, OWNER.password)
  }
  const client = (cookie?: string) => rpcTestClient(app, HOST, cookie).admin.apiKeys
  /** Issues a key as the owner and returns its plain value and public id. */
  const issue = async (cookie: string, permissions: string[], channelIds?: string[]) => {
    const res = await client(cookie).create.$post({
      json: { name: "ERP", permissions, channelIds },
    })
    expect(res.status).toBe(200)
    return (await res.json()) as { publicId: string; key: string }
  }
  return { sqlite, client, login, loginOwner, post, issue }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

describe("admin.apiKeys", () => {
  it("returns the key once on create; list and revoke never return it", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()

    const res = await h.client(cookie).create.$post({
      json: { name: "ERP", permissions: ["orders:read"], channelIds: ["chn_main"] },
    })
    expect(res.status).toBe(200)
    const created = (await res.json()) as { ok: true; publicId: string; key: string }
    expect(created.key).toMatch(/^omk_live_/)

    const listed = await h.client(cookie).list.$post()
    expect(listed.status).toBe(200)
    const text = await listed.text()
    expect(text).toContain(created.publicId)
    expect(text).not.toContain(created.key)
    expect(text).not.toContain(
      h.sqlite.write.prepare("SELECT key_hash FROM api_keys").pluck().get() as string,
    )

    const revoked = await h.client(cookie).revoke.$post({ json: { publicId: created.publicId } })
    expect(revoked.status).toBe(200)
    expect(await revoked.json()).toEqual({ ok: true })
    expect(
      h.sqlite.write
        .prepare("SELECT count(*) FROM audit_log WHERE action = 'apiKeys:write'")
        .pluck()
        .get(),
    ).toBe(2)
  })

  it("answers 403 without apiKeys permissions", async () => {
    const h = await harness()
    await h.loginOwner()
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_norole00002",
      name: "N",
      email: "n@example.com",
      password: "norole-password-1",
      now: NOW,
    })
    const cookie = await h.login("n@example.com", "norole-password-1")
    expect((await h.client(cookie).list.$post()).status).toBe(403)
    const res = await h.client(cookie).create.$post({
      json: { name: "x", permissions: ["orders:read"] },
    })
    expect(res.status).toBe(403)
    expect(h.sqlite.write.prepare("SELECT count(*) FROM api_keys").pluck().get()).toBe(0)
  })
})

describe("admin API with a machine key (Authorization: Bearer)", () => {
  const bearer = (key: string, extra: Record<string, string> = {}) => ({
    authorization: `Bearer ${key}`,
    ...extra,
  })

  it("acts within its permissions and channel, and audits the key as the actor", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const { key, publicId } = await h.issue(
      cookie,
      ["settings:read", "settings:write"],
      ["chn_main"],
    )

    expect((await h.post("redirects/list", {}, bearer(key))).status).toBe(200)
    const created = await h.post("redirects/create", { fromPath: "/a", toPath: "/b" }, bearer(key))
    expect(created.status).toBe(200)

    const keyId = h.sqlite.write
      .prepare("SELECT id FROM api_keys WHERE public_id = ?")
      .pluck()
      .get(publicId)
    expect(
      h.sqlite.write
        .prepare("SELECT actor_type, actor_id FROM audit_log WHERE entity_type = 'redirect'")
        .get(),
    ).toEqual({ actor_type: "apiKey", actor_id: keyId })
  })

  it("answers 403 for a permission the key lacks and for a channel outside the key", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const { key } = await h.issue(cookie, ["settings:read"], ["chn_main"])

    const write = await h.post("redirects/create", { fromPath: "/a", toPath: "/b" }, bearer(key))
    expect(write.status).toBe(403)
    const other = await h.post(
      "redirects/list",
      {},
      bearer(key, { "x-openmers-channel": WHOLESALE.code }),
    )
    expect(other.status).toBe(403)
    expect(h.sqlite.write.prepare("SELECT count(*) FROM redirects").pluck().get()).toBe(0)
  })

  it("answers 401 for unknown, malformed and revoked keys, without falling back to the cookie", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const { key, publicId } = await h.issue(cookie, ["settings:read"])
    const list = (authorization: string) => h.post("redirects/list", {}, { authorization, cookie })

    expect((await list(`Bearer omk_live_${"0".repeat(64)}`)).status).toBe(401)
    expect((await list("Bearer not-a-key")).status).toBe(401)
    expect((await list(`Basic ${key}`)).status).toBe(401)
    expect((await list(`Bearer ${key}`)).status).toBe(200)

    expect((await h.client(cookie).revoke.$post({ json: { publicId } })).status).toBe(200)
    expect((await list(`Bearer ${key}`)).status).toBe(401)
  })

  it("stops working when the issuing admin is suspended", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const { key } = await h.issue(cookie, ["settings:read"])
    h.sqlite.write.prepare("UPDATE admin_users SET status = 'suspended'").run()
    expect((await h.post("redirects/list", {}, bearer(key))).status).toBe(401)
  })

  it("cannot reach session-only routes even when the key carries their permission", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const { key } = await h.issue(cookie, [
      "settings:read",
      "admins:read",
      "admins:write",
      "roles:read",
      "apiKeys:read",
      "apiKeys:write",
      "agent:use",
    ])
    for (const [path, input] of [
      ["me", {}],
      ["agent/status", {}],
      ["admins/list", {}],
      ["roles/list", {}],
      ["invites/create", { email: "x@example.com" }],
      ["apiKeys/list", {}],
      ["apiKeys/create", { name: "child", permissions: ["settings:read"] }],
      ["agent/sessions/list", {}],
      ["agent/approve", { sessionId: "x", toolCallId: "y" }],
    ] as const) {
      expect((await h.post(path, input, bearer(key))).status, path).toBe(403)
    }
    expect(h.sqlite.write.prepare("SELECT count(*) FROM api_keys").pluck().get()).toBe(1)
  })

  it("keeps the cookie session's CSRF origin rule for form-typed posts", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const form = { "content-type": "text/plain", cookie }
    expect((await h.post("redirects/list", {}, form)).status).toBe(403)
    expect((await h.post("redirects/list", {}, { ...form, origin: `http://${HOST}` })).status).toBe(
      200,
    )
  })
})
