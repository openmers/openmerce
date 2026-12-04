import { createChannelRegistry, loadChannels } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"

const NOW = 1_700_000_000_000
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }
const SETUP_URL = "http://shop.test/rpc/admin/setup/create"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** Fresh install; the registry version never changes, so only `invalidate` can refresh it. */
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
  const call = (input: unknown) =>
    app.request(SETUP_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ json: input }),
    })
  const defaultChannel = async () => (await loadChannels(platform)).find((c) => c.isDefault)
  return { call, channels, defaultChannel }
}

describe("admin.setup.create store step", () => {
  it("sets the default channel's currency, language and timezone", async () => {
    const h = harness()
    const store = { currency: "TRY", lang: "tr", timezone: "Europe/Istanbul" }
    expect((await h.call({ ...OWNER, store })).status).toBe(200)
    expect(await h.defaultChannel()).toMatchObject({
      defaultCurrency: "TRY",
      currencies: ["TRY"],
      defaultLang: "tr",
      langs: ["tr"],
      timezone: "Europe/Istanbul",
    })
    const cached = (await h.channels.get(NOW)).channels.find((c) => c.isDefault)
    expect(cached?.defaultCurrency).toBe("TRY")
  })

  it("keeps the defaults without store", async () => {
    const h = harness()
    expect((await h.call(OWNER)).status).toBe(200)
    expect(await h.defaultChannel()).toMatchObject({
      defaultCurrency: "USD",
      defaultLang: "en",
      timezone: "UTC",
    })
  })

  it.each([
    { currency: "usd", lang: "en", timezone: "UTC" },
    { currency: "USD", lang: "english", timezone: "UTC" },
    { currency: "USD", lang: "en", timezone: "Mars/Olympus" },
  ])("rejects an invalid store with 400 (%o)", async (store) => {
    const h = harness()
    expect((await h.call({ ...OWNER, store })).status).toBe(400)
    expect(await h.defaultChannel()).toMatchObject({ defaultCurrency: "USD", timezone: "UTC" })
  })
})
