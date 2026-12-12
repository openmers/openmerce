import { assertNoFullScan, openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { createDefaultChannel, insertChannel, loadChannels } from "../../../channels"
import { createPriceList } from "../../../pricing/priceLists/createPriceList"
import { createProduct } from "../createProduct"
import type { CatalogCtx } from "../types"
import { listProducts, listProductsQuery, unpricedVariantProductIdsQuery } from "./listProducts"

const NOW = 1_700_000_000_000

async function prepare() {
  const conn = openTestDb()
  const p = sqlitePlatform(conn)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
  await insertChannel(
    p,
    {
      publicId: "chn_other",
      code: "other",
      defaultCurrency: "USD",
      currencies: ["USD"],
      defaultLang: "en",
      langs: ["en"],
    },
    NOW,
  )
  conn
    .prepare(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('standard','Standard',?,?)",
    )
    .run(NOW, NOW)
  const channel = async (publicId: string) => {
    const found = (await loadChannels(p)).find((c) => c.publicId === publicId)
    if (!found) throw new Error(`missing channel ${publicId}`)
    return found
  }
  const ctxFor = (channel: CatalogCtx["channel"]): CatalogCtx => ({
    platform: p,
    channel,
    actor: { type: "admin", id: 1, permissions: new Set(["products:read", "products:write"]) },
    now: NOW,
    requestId: "req_list",
    lang: "en",
  })
  return { conn, p, channel, ctxFor }
}

function variantIdOf(conn: Database.Database, sku: string): number {
  const id = conn.prepare("SELECT id FROM product_variants WHERE sku = ?").pluck().get(sku)
  if (typeof id !== "number") throw new Error(`missing variant ${sku}`)
  return id
}

function price(conn: Database.Database, priceListId: number, variantId: number): void {
  conn
    .prepare(
      "INSERT INTO prices (price_list_id, variant_id, min_qty, amount, currency, created_at, updated_at) VALUES (?,?,1,1000,'USD',?,?)",
    )
    .run(priceListId, variantId, NOW, NOW)
}

describe("listProducts unpriced variant flag", () => {
  it("flags only products with an unpriced variant in the channel's default list", async () => {
    const { conn, p, channel, ctxFor } = await prepare()
    const main = await channel("chn_main")
    const other = await channel("chn_other")
    const mainCtx = ctxFor(main)

    const base = await createPriceList(mainCtx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    const otherList = await createPriceList(ctxFor(other), {
      name: "Other",
      currency: "USD",
      type: "base",
      includesTax: true,
    })

    const create = (slug: string, sku: string) =>
      createProduct(mainCtx, {
        translations: [{ lang: "en", name: slug, slug }],
        variants: [{ sku, taxCategoryCode: "standard" }],
      })

    const priced = await create("priced", "SKU-PRICED")
    const unpriced = await create("unpriced", "SKU-UNPRICED")
    const foreignList = await create("foreign-list", "SKU-FOREIGN")

    const mainListId = conn
      .prepare("SELECT id FROM price_lists WHERE public_id = ?")
      .pluck()
      .get(base.publicId) as number
    const otherListId = conn
      .prepare("SELECT id FROM price_lists WHERE public_id = ?")
      .pluck()
      .get(otherList.publicId) as number
    price(conn, mainListId, variantIdOf(conn, "SKU-PRICED"))
    price(conn, otherListId, variantIdOf(conn, "SKU-FOREIGN"))

    const page = await listProducts(ctxFor(await channel("chn_main")), { limit: 100 })
    const flag = (publicId: string) =>
      page.items.find((item) => item.publicId === publicId)?.hasUnpricedVariant
    expect(flag(priced.publicId)).toBe(false)
    expect(flag(unpriced.publicId)).toBe(true)
    expect(flag(foreignList.publicId)).toBe(true)

    assertNoFullScan(
      conn,
      unpricedVariantProductIdsQuery(
        p.db,
        mainListId,
        page.items.map((_, index) => index + 1),
      )?.toSQL() ?? { sql: "SELECT 1", params: [] },
    )
  })

  it("searches by name or SKU, case-insensitively, with literal wildcards", async () => {
    const { channel, ctxFor } = await prepare()
    const ctx = ctxFor(await channel("chn_main"))
    const create = (name: string, sku: string) =>
      createProduct(ctx, {
        translations: [{ lang: "en", name, slug: sku.toLowerCase() }],
        variants: [{ sku, taxCategoryCode: "standard" }],
      })
    const shirt = await create("Blue Shirt", "TSH-001")
    const mug = await create("Coffee Mug", "MUG_100")
    await create("Plain Cap", "CAP-1")

    const ids = async (q: string) =>
      (await listProducts(ctx, { q, limit: 100 })).items.map((item) => item.publicId)
    expect(await ids("shirt")).toEqual([shirt.publicId])
    expect(await ids("mug_")).toEqual([mug.publicId])
    expect(await ids("tsh-0")).toEqual([shirt.publicId])
    expect(await ids("%")).toEqual([])
    expect(await ids("  ")).toHaveLength(3)
  })

  it("matches a name in another language or a channel override, without a full scan", async () => {
    const { conn, p, channel, ctxFor } = await prepare()
    const ctx = ctxFor(await channel("chn_main"))
    const product = await createProduct(ctx, {
      translations: [
        { lang: "en", name: "Blue Shirt", slug: "blue-shirt" },
        { lang: "tr", name: "Mavi Gömlek", slug: "mavi-gomlek" },
      ],
      variants: [{ sku: "TSH-1", taxCategoryCode: "standard" }],
    })
    await createProduct(ctx, {
      translations: [{ lang: "en", name: "Plain Cap", slug: "plain-cap" }],
      variants: [{ sku: "CAP-1", taxCategoryCode: "standard" }],
    })
    conn
      .prepare(
        `INSERT INTO product_translations (product_id, channel_id, lang, name, slug, created_at, updated_at)
         SELECT p.id, c.id, 'en', 'Summer Special Tee', 'summer-tee', ?, ?
         FROM products p, channels c WHERE p.public_id = ? AND c.public_id = 'chn_other'`,
      )
      .run(NOW, NOW, product.publicId)

    const ids = async (q: string) =>
      (await listProducts(ctx, { q, limit: 100 })).items.map((item) => item.publicId)
    expect(await ids("gömlek")).toEqual([product.publicId])
    expect(await ids("summer special")).toEqual([product.publicId])
    expect((await listProducts(ctx, { q: "summer" })).items[0]?.name).toBe("Blue Shirt")
    assertNoFullScan(conn, listProductsQuery(p.db, { q: "summer" }).toSQL())
  })

  it("returns false for every product when the channel has no default list", async () => {
    const { conn, channel, ctxFor } = await prepare()
    const main = await channel("chn_main")
    const mainCtx = ctxFor(main)
    await createProduct(mainCtx, {
      translations: [{ lang: "en", name: "bare", slug: "bare" }],
      variants: [{ sku: "SKU-BARE", taxCategoryCode: "standard" }],
    })

    conn.prepare("UPDATE channels SET default_price_list_id = NULL").run()
    const page = await listProducts(ctxFor(await channel("chn_main")), { limit: 100 })
    expect(page.items.map((item) => item.hasUnpricedVariant)).toEqual([false])
  })
})
