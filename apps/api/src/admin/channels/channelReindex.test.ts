import { describe, expect, it } from "vitest"
import { twoChannels } from "../__testing__/twoChannels"

type Detail = {
  defaultCurrency: string
  currencies: string[]
  defaultLang: string
  langs: string[]
  timezone: string
  version: number
}

async function setup() {
  const t = await twoChannels()
  const jobs = () =>
    (
      t.h.sqlite.write
        .prepare("SELECT COUNT(*) AS n FROM outbox WHERE event = 'catalog.full_reindex'")
        .get() as { n: number }
    ).n
  const current = async () => {
    const { version, ...rest } = (await t.asOwner("channels/get", { id: "chn_main" }))
      .body as Detail
    const { defaultCurrency, currencies, defaultLang, langs, timezone } = rest
    return { id: "chn_main", version, defaultCurrency, currencies, defaultLang, langs, timezone }
  }
  return { ...t, jobs, current }
}

describe("admin.channels.update reindex", () => {
  it("a timezone change enqueues no full reindex", async () => {
    const t = await setup()
    const input = await t.current()
    const res = await t.asOwner("channels/update", { ...input, timezone: "Europe/Berlin" })
    expect(res.status).toBe(200)
    expect(t.jobs()).toBe(0)
  })

  it("a language change enqueues one full reindex; a conflict enqueues none", async () => {
    const t = await setup()
    const input = await t.current()
    const langs = [...input.langs, input.langs.includes("de") ? "fr" : "de"]
    expect(
      (await t.asOwner("channels/update", { ...input, version: input.version + 9, langs })).status,
    ).toBe(409)
    expect(t.jobs()).toBe(0)
    expect((await t.asOwner("channels/update", { ...input, langs })).status).toBe(200)
    expect(t.jobs()).toBe(1)
  })

  it("a default currency change enqueues a full reindex", async () => {
    const t = await setup()
    const input = await t.current()
    const next = input.defaultCurrency === "USD" ? "EUR" : "USD"
    const currencies = [...new Set([...input.currencies, next])]
    const res = await t.asOwner("channels/update", { ...input, defaultCurrency: next, currencies })
    expect(res.status).toBe(200)
    expect(t.jobs()).toBe(1)
  })
})
