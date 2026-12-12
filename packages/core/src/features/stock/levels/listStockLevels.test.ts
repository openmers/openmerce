import { assertNoFullScan, describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { listStockLevels, listStockLevelsQuery } from "./listStockLevels"

const NOW = 1_700_000_000_000

function seed(db: Database.Database) {
  let n = 0
  const run = (text: string, ...args: unknown[]) =>
    Number(db.prepare(text).run(...args).lastInsertRowid)
  const channel = run(
    `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
     VALUES ('chn_1', 'c1', 'USD', '["USD"]', '["en"]', ?, ?)`,
    NOW,
    NOW,
  )
  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const product = (name: string) => {
    const id = run(
      "INSERT INTO products (public_id, created_at, updated_at) VALUES (?, ?, ?)",
      `prod_${++n}`,
      NOW,
      NOW,
    )
    run(
      `INSERT INTO product_translations (product_id, lang, name, slug, created_at, updated_at)
       VALUES (?, 'en', ?, ?, ?, ?)`,
      id,
      name,
      `slug-${n}`,
      NOW,
      NOW,
    )
    return id
  }
  const variant = (productId: number, sku: string, deletedAt: number | null = null) =>
    run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      `var_${sku}`,
      productId,
      sku,
      tax,
      deletedAt,
      NOW,
      NOW,
    )
  const location = (linked: boolean) => {
    const id = run(
      "INSERT INTO stock_locations (public_id, name, created_at, updated_at) VALUES (?, 'W', ?, ?)",
      `loc_${++n}`,
      NOW,
      NOW,
    )
    if (linked) {
      run(
        `INSERT INTO channel_stock_locations (channel_id, location_id, priority, created_at, updated_at)
         VALUES (?, ?, 0, ?, ?)`,
        channel,
        id,
        NOW,
        NOW,
      )
    }
    return id
  }
  const level = (variantId: number, locationId: number, onHand: number, reserved = 0, safety = 0) =>
    run(
      `INSERT INTO stock_levels (variant_id, location_id, on_hand, reserved, safety, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      variantId,
      locationId,
      onHand,
      reserved,
      safety,
      NOW,
      NOW,
    )
  return { channel, product, variant, location, level }
}

describeOnTargets("listStockLevels", (getDb) => {
  const setup = () => {
    const db = getDb()
    const s = seed(db)
    const p = sqlitePlatform(db)
    const ctx = { platform: p, channel: { id: s.channel }, lang: "en" } as unknown as Parameters<
      typeof listStockLevels
    >[0]
    const shirt = s.product("Blue shirt")
    const mug = s.product("Coffee mug")
    const a = s.location(true)
    const b = s.location(true)
    const foreign = s.location(false)
    const shirtM = s.variant(shirt, "SHIRT-M")
    s.level(shirtM, a, 10, 2, 1)
    s.level(shirtM, b, 5)
    s.level(shirtM, foreign, 100)
    s.level(s.variant(mug, "MUG_1"), a, 3)
    s.level(s.variant(mug, "MUG-OLD", NOW), a, 1)
    s.variant(mug, "MUG-UNTRACKED")
    return { db, p, ctx, channel: s.channel }
  }

  it("sums the channel's warehouses per tracked variant and pages by variant id", async () => {
    const { db, p, ctx, channel } = setup()
    const first = await listStockLevels(ctx, { limit: 1 })
    expect(first.items).toEqual([
      {
        variantId: "var_SHIRT-M",
        sku: "SHIRT-M",
        productName: "Blue shirt",
        onHand: 15,
        reserved: 2,
        available: 12,
      },
    ])
    const second = await listStockLevels(ctx, { limit: 1, cursor: first.nextCursor ?? "" })
    expect(second.items.map((row) => row.sku)).toEqual(["MUG_1"])
    expect(second.nextCursor).toBeNull()
    assertNoFullScan(
      db,
      listStockLevelsQuery(p.db, channel, { cursor: "1", lang: "en", threshold: 5 }).toSQL(),
    )
  })

  it("filters by SKU or product name with literal wildcards", async () => {
    const { ctx } = setup()
    const skus = async (q: string) =>
      (await listStockLevels(ctx, { q })).items.map((row) => row.sku)
    expect(await skus("shirt")).toEqual(["SHIRT-M"])
    expect(await skus("mug")).toEqual(["MUG_1"])
    expect(await skus("G_1")).toEqual(["MUG_1"])
    expect(await skus("%")).toEqual([])
  })

  it("keeps only variants at or below the channel low-stock threshold when lowOnly", async () => {
    const { ctx } = setup()
    const page = await listStockLevels(ctx, { lowOnly: true })
    expect(page.items.map((row) => [row.sku, row.available])).toEqual([["MUG_1", 3]])
  })

  it("rejects a malformed cursor", async () => {
    const { ctx } = setup()
    await expect(listStockLevels(ctx, { cursor: "x" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })
})
