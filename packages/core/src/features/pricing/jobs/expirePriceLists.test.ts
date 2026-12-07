import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { type CatalogCtx, createProduct, getProduct } from "../../catalog"
import { createDefaultChannel, loadChannels } from "../../channels"
import { createPriceList } from "../priceLists/createPriceList"
import { setPrices } from "../prices/setPrices"
import { expirePriceLists } from "./expirePriceLists"

const NOW = Date.UTC(2026, 11, 6, 12)

describeOnTargets("expirePriceLists", (getDb) => {
  const seed = async () => {
    const p = sqlitePlatform(getDb())
    await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
    const channel = (await loadChannels(p))[0]
    if (!channel) throw new Error("varsayılan kanal yok")
    getDb()
      .prepare(
        "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
      )
      .run("standard", "standard", NOW, NOW)
    const ctx: CatalogCtx = {
      platform: p,
      channel,
      actor: { type: "admin", id: 1, permissions: new Set(["prices:write"]) },
      now: NOW,
      requestId: "req_pricing_job",
      lang: "en",
    }
    const product = await createProduct(ctx, {
      translations: [{ lang: "en", name: "Kalem", slug: "kalem" }],
      variants: [
        { sku: "K-1", taxCategoryCode: "standard" },
        { sku: "K-2", taxCategoryCode: "standard" },
      ],
    })
    const variants = (await getProduct(ctx, product.publicId))?.variants.map((v) => v.publicId)
    const [a, b] = variants as [string, string]
    return { p, ctx, a, b, product: product.publicId }
  }

  const statusOf = (publicId: string) =>
    getDb().prepare("SELECT status FROM price_lists WHERE public_id = ?").pluck().get(publicId)

  it("expires past lists, keeps future ones, queues one reindex and reruns as a no-op", async () => {
    const { p, ctx, a, b, product } = await seed()
    const base = await createPriceList(ctx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    const past = await createPriceList(ctx, {
      name: "Past",
      currency: "USD",
      type: "sale",
      includesTax: true,
      endsAt: NOW - 1,
    })
    const future = await createPriceList(ctx, {
      name: "Future",
      currency: "USD",
      type: "sale",
      includesTax: true,
      endsAt: NOW + 1_000,
    })
    await setPrices(ctx, {
      priceListPublicId: base.publicId,
      items: [{ variantPublicId: a, amount: 1000 }],
    })
    await setPrices(ctx, {
      priceListPublicId: past.publicId,
      items: [
        { variantPublicId: a, amount: 900 },
        { variantPublicId: b, amount: 800 },
      ],
    })
    getDb()
      .prepare(
        "UPDATE channels SET default_price_list_id = (SELECT id FROM price_lists WHERE public_id = ?)",
      )
      .run(past.publicId)
    getDb().prepare("DELETE FROM outbox").run()

    expect(await expirePriceLists({ platform: p, now: NOW })).toEqual({
      expired: 1,
      nextCursor: null,
    })
    expect(statusOf(past.publicId)).toBe("expired")
    expect(statusOf(future.publicId)).toBe("active")
    expect(statusOf(base.publicId)).toBe("active")
    // Both variants belong to one product: the dedupe key collapses them into one reindex row.
    expect(
      getDb().prepare("SELECT count(*) FROM outbox WHERE kind = 'reindex'").pluck().get(),
    ).toBe(1)
    expect(getDb().prepare("SELECT dedupe_key FROM outbox").pluck().get()).toBe(
      `product:${product}`,
    )

    getDb().prepare("DELETE FROM outbox").run()
    expect(await expirePriceLists({ platform: p, now: NOW + 1 })).toEqual({
      expired: 0,
      nextCursor: null,
    })
    expect(getDb().prepare("SELECT count(*) FROM outbox").pluck().get()).toBe(0)
  })

  it("walks expired lists with limit and cursor", async () => {
    const { p, ctx } = await seed()
    const first = await createPriceList(ctx, {
      name: "One",
      currency: "USD",
      type: "sale",
      includesTax: true,
      endsAt: NOW - 2,
    })
    const second = await createPriceList(ctx, {
      name: "Two",
      currency: "USD",
      type: "sale",
      includesTax: true,
      endsAt: NOW - 3,
    })

    const one = await expirePriceLists({ platform: p, now: NOW }, { limit: 1 })
    expect(one.expired).toBe(1)
    expect(one.nextCursor).not.toBeNull()
    expect(statusOf(first.publicId)).toBe("expired")
    expect(statusOf(second.publicId)).toBe("active")

    const two = await expirePriceLists(
      { platform: p, now: NOW },
      { limit: 1, cursor: one.nextCursor ?? 0 },
    )
    expect(two.expired).toBe(1)
    expect(statusOf(second.publicId)).toBe("expired")

    expect(
      await expirePriceLists({ platform: p, now: NOW }, { limit: 1, cursor: two.nextCursor ?? 0 }),
    ).toEqual({ expired: 0, nextCursor: null })
  })
})
