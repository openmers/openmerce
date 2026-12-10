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
  const post = (path: string, input: unknown) =>
    app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input ?? {}),
    })
  const login = async (email: string, password: string) =>
    cookieOf(await post("auth/login", { email, password }))
  const loginOwner = async () => {
    expect((await post("setup/create", OWNER)).status).toBe(200)
    return login(OWNER.email, OWNER.password)
  }
  const client = (cookie?: string) => rpcTestClient(app, HOST, cookie).admin.apiKeys
  return { sqlite, client, login, loginOwner }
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
