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
      body: JSON.stringify({ json: input }),
    })
  const loginOwner = async () => {
    expect((await post("setup/create", OWNER)).status).toBe(200)
    return cookieOf(await post("auth/login", { email: OWNER.email, password: OWNER.password }))
  }
  return { app, sqlite, post, loginOwner }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

describe("admin.themes", () => {
  it("returns the seeded default theme for the current channel", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const themes = rpcTestClient(h.app, HOST, cookie).admin.themes
    const res = await themes.state.$post({ json: {} })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      theme: { id: string; name: string }
      publishedBuild: { state: string }
      settings: { version: number }
    }
    expect(body.theme).toMatchObject({ name: "Default" })
    expect(body.publishedBuild).toMatchObject({ state: "ready" })
    expect(body.settings.version).toBe(0)
  })

  it("seeds the default theme for a channel created before themes existed", async () => {
    const h = await harness()
    const cookie = await h.loginOwner()
    const themes = rpcTestClient(h.app, HOST, cookie).admin.themes
    h.sqlite.write.prepare("DELETE FROM channel_themes").run()
    h.sqlite.write.prepare("DELETE FROM theme_settings").run()
    const res = await themes.state.$post({ json: {} })
    expect(res.status).toBe(200)
    expect(((await res.json()) as { theme: { name: string } }).theme.name).toBe("Default")
  })

  it("answers 403 without themes:write", async () => {
    const h = await harness()
    await h.loginOwner()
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
    const themes = rpcTestClient(h.app, HOST, cookieOf(login)).admin.themes
    const res = await themes.saveDraftSettings.$post({
      json: { themeId: "thm_x", settings: { color: "red" }, expectedVersion: 0 },
    })
    expect(res.status).toBe(403)
  })
})
