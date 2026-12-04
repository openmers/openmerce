import { createChannelRegistry, loadChannels } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../app"
import { createNodePlatform } from "../platform/node"
import { openNodeSqlite } from "../platform/node/sqlite"

const NOW = 1_700_000_000_000
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** Fresh install: migrated DB without any channel, version never changes (like the settings version). */
function harness() {
  const file = openTestDb({ file: true })
  const sqlite = openNodeSqlite(file.path)
  const platform = createNodePlatform({ sqlite, now: () => NOW, kek: "test-kek" })
  closers.push(() => {
    platform.close()
    file.close()
  })
  const channels = createChannelRegistry({
    load: () => loadChannels(platform),
    version: async () => 1,
  })
  const app = createApp({
    platform,
    channels,
    now: () => NOW,
    https: false,
    authSecret: "test-auth-secret-0123456789abcdef0123",
  })
  const call = (url: string, input?: unknown) =>
    app.request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
  return { platform, call }
}

describe("fresh install without a channel", () => {
  it("shop calls 404 and create no channel", async () => {
    const h = harness()
    const res = await h.call("http://shop.test/rpc/shop/health")
    expect(res.status).toBe(404)
    expect(await loadChannels(h.platform)).toHaveLength(0)
  })

  it("the first admin call creates the default channel for its host; setup then works", async () => {
    const h = harness()
    const me = await h.call("http://shop.test:5173/rpc/admin/me")
    expect(me.status).toBe(403)
    expect(await me.json()).toMatchObject({ json: { code: "SETUP_REQUIRED" } })

    const [channel, ...rest] = await loadChannels(h.platform)
    expect(rest).toHaveLength(0)
    expect(channel?.isDefault).toBe(true)
    expect(channel?.domains.map((d) => d.domain)).toEqual(["shop.test"])

    expect((await h.call("http://shop.test/rpc/admin/setup/create", OWNER)).status).toBe(200)
    const login = await h.call("http://shop.test/rpc/admin/auth/login", {
      email: OWNER.email,
      password: OWNER.password,
    })
    expect(login.status).toBe(200)
  })

  it("concurrent first admin calls create exactly one channel", async () => {
    const h = harness()
    await Promise.all([1, 2, 3].map(() => h.call("http://shop.test/rpc/admin/me")))
    expect(await loadChannels(h.platform)).toHaveLength(1)
  })
})
