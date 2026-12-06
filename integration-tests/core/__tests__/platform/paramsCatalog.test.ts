import {
  type Channel,
  createPriceList,
  createProduct,
  getPrices,
  getProduct,
  listProducts,
  loadChannels,
  setPrices,
} from "@openmers/core"
import { createChannel, describeOnTargets, withD1ParamLimit } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../../../packages/core/src/features/__testing__/sqlitePlatform"
import { loadProductSource } from "../../../../packages/core/src/features/catalogIndex/load/loadProductSource"
import { catalogCtx, NOW, seedTaxCategory } from "../catalog/helpers"

type Platform = ReturnType<typeof sqlitePlatform>

async function setup(getDb: () => Database.Database, variantCount: number) {
  // Real D1 rejects a statement with more than 100 bound parameters; the wrapper makes that visible here.
  const p = sqlitePlatform(withD1ParamLimit(getDb()))
  const channel = await loadChannel(p)
  seedTaxCategory(getDb())
  const ctx = catalogCtx(p, channel)
  const product = await createProduct(ctx, {
    status: "active",
    translations: [{ lang: "en", name: "Many", slug: "many" }],
    variants: Array.from({ length: variantCount }, (_, i) => ({
      sku: `SKU-${i}`,
      taxCategoryCode: "standard",
    })),
  })
  const detail = await getProduct(ctx, product.publicId)
  const variantIds = (detail?.variants ?? []).map((variant) => variant.publicId)
  if (variantIds.length !== variantCount) throw new Error("variant seed failed")
  return { p, ctx, product: product.publicId, variantIds }
}

async function loadChannel(p: Platform): Promise<Channel> {
  await createChannel(p, { domain: "shop.test" })
  const channel = (await loadChannels(p))[0]
  if (!channel) throw new Error("channel seed failed")
  return channel
}

describeOnTargets("D1 bound-parameter limit: catalog reads", (getDb) => {
  it("getProduct resolves more than 200 variants through chunked id reads", async () => {
    const { ctx, product, variantIds } = await setup(getDb, 220)
    const detail = await getProduct(ctx, product)
    expect(detail?.variants.map((vars) => vars.publicId)).toEqual(variantIds)
  }, 60_000)

  it("getPrices reads more than 200 variant public ids in chunks", async () => {
    const { ctx, variantIds } = await setup(getDb, 220)
    const base = await createPriceList(ctx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    await setPrices(ctx, {
      priceListPublicId: base.publicId,
      items: variantIds.map((variantPublicId) => ({ variantPublicId, amount: 1000 })),
    })
    const rows = await getPrices(ctx, { variantPublicIds: variantIds })
    expect(rows).toHaveLength(variantIds.length)
  }, 60_000)

  it("loadProductSource reads more than 200 variants in chunks", async () => {
    const { p, product } = await setup(getDb, 220)
    const loaded = await loadProductSource(p.db, product)
    expect(loaded?.source?.variants).toHaveLength(220)
  }, 60_000)

  it("listProducts translates a full page of 100 ids", async () => {
    const { p, ctx } = await setup(getDb, 1)
    insertProducts(getDb(), 100, NOW)
    const page = await listProducts(ctx, { limit: 200 })
    expect(page.items).toHaveLength(100)
    expect(page.items.every((item) => item.name !== "")).toBe(true)
    expect(p.db).toBeDefined()
  })
})

/** Writes products + their English translation directly; the list read is what this test exercises. */
function insertProducts(conn: Database.Database, count: number, now: number): void {
  const product = conn.prepare(
    `INSERT INTO products (public_id, status, version, created_at, updated_at)
     VALUES (?, 'active', 0, ?, ?)`,
  )
  const translation = conn.prepare(
    `INSERT INTO product_translations (product_id, lang, name, slug, created_at, updated_at)
     VALUES (?, 'en', ?, ?, ?, ?)`,
  )
  for (let i = 0; i < count; i++) {
    const id = Number(product.run(`prod_bulk_${i}`, now + i, now + i).lastInsertRowid)
    translation.run(id, `Bulk ${i}`, `bulk-${i}`, now, now)
  }
}
