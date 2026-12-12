import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { type CatalogCtx, createProduct, getProduct } from "../../catalog"
import { createDefaultChannel, loadChannels } from "../../channels"
import { createPriceList } from "../priceLists/createPriceList"
import { setPrices } from "../prices/setPrices"
import { setRate } from "../rates/rates"
import { convertCurrency } from "./convertCurrency"

const NOW = Date.UTC(2026, 11, 6, 12)
const DAY = "2026-12-06"
const RATE = { day: DAY, base: "USD", quote: "EUR", rateE9: 500_000_000, source: "manual" }

describeOnTargets("convertCurrency", (getDb) => {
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
    const source = await createPriceList(ctx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    const target = await createPriceList(ctx, {
      name: "EUR",
      currency: "EUR",
      type: "sale",
      includesTax: true,
    })
    getDb()
      .prepare(
        `UPDATE price_lists SET fx_source_price_list_id =
          (SELECT id FROM price_lists WHERE public_id = ?) WHERE public_id = ?`,
      )
      .run(source.publicId, target.publicId)
    await setRate(p, RATE, NOW)
    return { p, ctx, a, b, source: source.publicId, target: target.publicId }
  }

  const targetPrices = () =>
    getDb()
      .prepare(
        `SELECT p.min_qty, p.amount, p.compare_at_amount, p.currency
          FROM prices p JOIN price_lists l ON l.id = p.price_list_id
          WHERE l.public_id = (SELECT public_id FROM price_lists WHERE currency = 'EUR')
          ORDER BY p.min_qty, p.amount`,
      )
      .all()

  it("converts exactly (half-up), chunks, and a rerun writes nothing", async () => {
    const { p, ctx, a, b, source, target } = await seed()
    await setPrices(ctx, {
      priceListPublicId: source,
      items: [
        { variantPublicId: a, amount: 1000, compareAtAmount: 1200 },
        { variantPublicId: a, minQty: 10, amount: 3 },
        { variantPublicId: b, amount: 7 },
      ],
    })

    const first = await convertCurrency(
      { platform: p, now: NOW },
      { priceListPublicId: target, chunkSize: 1 },
    )
    expect(first).toEqual({ read: 3, written: 3, skipped: 0 })
    expect(targetPrices()).toEqual([
      { min_qty: 1, amount: 4, compare_at_amount: null, currency: "EUR" },
      { min_qty: 1, amount: 500, compare_at_amount: 600, currency: "EUR" },
      { min_qty: 10, amount: 2, compare_at_amount: null, currency: "EUR" },
    ])

    const second = await convertCurrency({ platform: p, now: NOW }, { priceListPublicId: target })
    expect(second).toEqual({ read: 3, written: 0, skipped: 3 })
    const targetCount = getDb()
      .prepare(
        `SELECT count(*) FROM prices p JOIN price_lists l ON l.id = p.price_list_id
          WHERE l.public_id = ?`,
      )
      .pluck()
      .get(target)
    expect(targetCount).toBe(3)
  })

  it("never overwrites an existing target price", async () => {
    const { p, ctx, a, b, source, target } = await seed()
    await setPrices(ctx, {
      priceListPublicId: source,
      items: [
        { variantPublicId: a, amount: 1000 },
        { variantPublicId: b, amount: 7 },
      ],
    })
    await setPrices(ctx, {
      priceListPublicId: target,
      items: [{ variantPublicId: a, amount: 999 }],
    })

    expect(await convertCurrency({ platform: p, now: NOW }, { priceListPublicId: target })).toEqual(
      {
        read: 2,
        written: 1,
        skipped: 1,
      },
    )
    const amounts = getDb()
      .prepare(
        `SELECT p.amount FROM prices p JOIN price_lists l ON l.id = p.price_list_id
          WHERE l.public_id = ? ORDER BY p.amount DESC`,
      )
      .pluck()
      .all(target)
    expect(amounts).toEqual([999, 4])
  })

  it("missing rate is a typed error and unsupported rounding is rejected", async () => {
    const { p, target } = await seed()
    await expect(
      convertCurrency({ platform: p, now: NOW }, { priceListPublicId: target, day: "2026-12-07" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    getDb()
      .prepare(`UPDATE price_lists SET fx_rounding = '{"mode":"ceil"}' WHERE public_id = ?`)
      .run(target)
    await expect(
      convertCurrency({ platform: p, now: NOW }, { priceListPublicId: target }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("rejects an impossible rate day", async () => {
    const { p, target } = await seed()
    for (const day of ["2026-13-45", "2026-02-30", "2026-00-10"]) {
      await expect(
        convertCurrency({ platform: p, now: NOW }, { priceListPublicId: target, day }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })
      await expect(setRate(p, { ...RATE, day }, NOW)).rejects.toMatchObject({
        code: "INVALID_INPUT",
      })
    }
  })

  it("derives minor-unit digits from the currencies when not given (USD -> JPY)", async () => {
    const { p, ctx, a, source, target } = await seed()
    getDb().prepare("UPDATE price_lists SET currency = 'JPY' WHERE public_id = ?").run(target)
    await setRate(p, { ...RATE, quote: "JPY", rateE9: 150_000_000_000 }, NOW)
    await setPrices(ctx, {
      priceListPublicId: source,
      items: [{ variantPublicId: a, amount: 1000 }],
    })
    await convertCurrency({ platform: p, now: NOW }, { priceListPublicId: target })
    const amount = getDb()
      .prepare(
        `SELECT p.amount FROM prices p JOIN price_lists l ON l.id = p.price_list_id
          WHERE l.public_id = ?`,
      )
      .pluck()
      .get(target)
    // 10.00 USD at 150 is 1500 yen, not 150000 "yen cents".
    expect(amount).toBe(1500)
  })
})
