import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import type { CatalogCtx } from "../../catalog"
import { createDefaultChannel, loadChannels } from "../../channels"
import { createPriceList } from "./createPriceList"

const NOW = Date.UTC(2026, 11, 6, 12)

describeOnTargets("createPriceList default list", (getDb) => {
  const setup = async () => {
    const p = sqlitePlatform(getDb())
    await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
    const channel = (await loadChannels(p))[0]
    if (!channel) throw new Error("no channel")
    const ctx: CatalogCtx = {
      platform: p,
      channel,
      actor: { type: "admin", id: 1, permissions: new Set(["prices:write"]) },
      now: NOW,
      requestId: "req_pl",
      lang: "en",
    }
    return ctx
  }
  const defaultOf = () =>
    getDb().prepare("SELECT default_price_list_id FROM channels").pluck().get()

  it("sets the first base list as the channel default and keeps it afterwards", async () => {
    const ctx = await setup()
    expect(defaultOf()).toBeNull()
    await createPriceList(ctx, { name: "Sale", currency: "USD", type: "sale", includesTax: true })
    expect(defaultOf()).toBeNull()
    const base = await createPriceList(ctx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    const id = getDb()
      .prepare("SELECT id FROM price_lists WHERE public_id = ?")
      .pluck()
      .get(base.publicId)
    expect(defaultOf()).toBe(id)
    await createPriceList(ctx, {
      name: "Base EUR",
      currency: "EUR",
      type: "base",
      includesTax: true,
    })
    expect(defaultOf()).toBe(id)
  })
})
