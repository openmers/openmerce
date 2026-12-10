import { createChannelRegistry, loadChannels, loadTaxConfig } from "@openmers/core"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "../../app"
import { createNodePlatform } from "../../platform/node"
import { openNodeSqlite } from "../../platform/node/sqlite"
import { rpcTestClient } from "../../rpc/__testing__/hc"

const NOW = 1_700_000_000_000
const OWNER = { name: "Owner", email: "owner@example.com", password: "correct-password-123" }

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
  const callPath = (path: string, input?: unknown, cookie?: string) =>
    app.request(`http://shop.test/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(input === undefined ? {} : { json: input }),
    })
  const call = (input: unknown) => callPath("setup/create", input)
  const login = () => callPath("auth/login", { email: OWNER.email, password: OWNER.password })
  const defaultChannel = async () => (await loadChannels(platform)).find((c) => c.isDefault)
  return { app, platform, call, callPath, login, channels, defaultChannel }
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((c) => c.startsWith("om_a="))
    ?.split(";")[0] ?? ""

describe("admin.setup.create store step", () => {
  it("sets the default channel's currency, language, timezone and tax display", async () => {
    const h = harness()
    const store = {
      currency: "TRY",
      lang: "tr",
      timezone: "Europe/Istanbul",
      country: "TR",
    }
    expect((await h.call({ ...OWNER, store })).status).toBe(200)
    expect(await h.defaultChannel()).toMatchObject({
      defaultCurrency: "TRY",
      currencies: ["TRY"],
      defaultLang: "tr",
      langs: ["tr"],
      timezone: "Europe/Istanbul",
      pricesIncludeTax: true,
    })
    const cached = (await h.channels.get(NOW)).channels.find((c) => c.isDefault)
    expect(cached?.defaultCurrency).toBe("TRY")
  })

  it("writes the TR preset with its zone and rates", async () => {
    const h = harness()
    const store = { currency: "TRY", lang: "tr", timezone: "Europe/Istanbul", country: "TR" }
    expect((await h.call({ ...OWNER, store })).status).toBe(200)
    const tax = await loadTaxConfig(h.platform)
    const zone = tax.zones.find((z) => z.name === "TR")
    expect(zone?.members).toEqual([{ country: "TR", region: null }])
    const codeById = new Map(tax.categories.map((c) => [c.id, c.code]))
    const rates = tax.rates
      .filter((rate) => rate.zoneId === zone?.id)
      .map((rate) => [codeById.get(rate.taxCategoryId), rate.rateBp])
      .sort()
    expect(rates).toEqual([
      ["reduced", 1000],
      ["standard", 2000],
      ["super_reduced", 100],
    ])
  })

  it("without store seeds standard and a product can use it", async () => {
    const h = harness()
    expect((await h.call(OWNER)).status).toBe(200)
    const tax = await loadTaxConfig(h.platform)
    expect(tax.categories.map((category) => category.code)).toEqual(["standard"])

    const cookie = cookieOf(await h.login())
    const products = rpcTestClient(h.app, "shop.test", cookie).admin.products
    const created = await products.create.$post({
      json: {
        translations: [{ lang: "en", name: "Mug", slug: "mug" }],
        variants: [{ sku: "MUG-1", taxCategoryCode: "standard" }],
      },
    })
    expect(created.status).toBe(200)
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
    { currency: "USD", lang: "en", timezone: "UTC", country: "tr" },
  ])("rejects an invalid store with 400 (%o)", async (store) => {
    const h = harness()
    expect((await h.call({ ...OWNER, store })).status).toBe(400)
    expect(await h.defaultChannel()).toMatchObject({ defaultCurrency: "USD", timezone: "UTC" })
  })
})
