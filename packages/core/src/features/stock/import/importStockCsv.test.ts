import { describe, expect, it } from "vitest"
import { NOW, prepare } from "../../catalog/products/__testing__/facetValuesHarness"
import { createProduct } from "../../catalog/products/createProduct"
import { importStockCsv } from "./importStockCsv"
import { parseStockCsv, STOCK_IMPORT_MAX_ROWS } from "./parseStockCsv"

async function seeded() {
  const h = await prepare()
  await createProduct(h.ctx, {
    status: "active",
    translations: [{ lang: "en", name: "Mug", slug: "mug" }],
    variants: [{ sku: "MUG-1", taxCategoryCode: "standard" }],
  })
  const run = (sql: string, ...args: unknown[]) => h.conn.prepare(sql).run(...args)
  for (const [publicId, name] of [
    ["loc_main", "Main"],
    ["loc_a", "Twin"],
    ["loc_b", "twin"],
  ]) {
    run(
      "INSERT INTO stock_locations (public_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
      publicId,
      name,
      NOW,
      NOW,
    )
  }
  const onHand = (location: string) =>
    h.conn
      .prepare(
        `SELECT on_hand FROM stock_levels WHERE location_id =
           (SELECT id FROM stock_locations WHERE public_id = ?)`,
      )
      .pluck()
      .get(location) as number | undefined
  return { ...h, onHand }
}

describe("parseStockCsv", () => {
  it("reads columns in any order and reports bad rows by line", () => {
    const parsed = parseStockCsv("On_Hand,SKU,location\n5,A,Main\n\n-1,B,Main\nx,,Main")
    expect(parsed.dataRows).toBe(3)
    expect(parsed.entries).toEqual([{ line: 2, sku: "A", location: "Main", onHand: 5 }])
    expect(parsed.errors).toEqual([
      { line: 4, message: `on_hand must be a whole number of at least 0, got "'-1"` },
      { line: 5, message: "missing value(s): sku" },
    ])
  })

  it("rejects a missing column and too many rows", () => {
    expect(parseStockCsv("sku,on_hand\nA,1").errors[0]?.message).toContain("location")
    const big = `sku,location,on_hand\n${"A,Main,1\n".repeat(STOCK_IMPORT_MAX_ROWS + 1)}`
    const parsed = parseStockCsv(big)
    expect(parsed.entries).toHaveLength(0)
    expect(parsed.errors[0]?.message).toContain(`limit is ${STOCK_IMPORT_MAX_ROWS}`)
  })
})

describe("importStockCsv", () => {
  it("applies valid rows and collects per-row errors", async () => {
    const h = await seeded()
    const csv = [
      "sku,location,on_hand",
      "MUG-1,main,12",
      "NOPE,Main,1",
      "MUG-1,Nowhere,1",
      "MUG-1,twin,1",
      "MUG-1,loc_b,4",
      "=HYPERLINK(1),Main,1",
    ].join("\n")
    const result = await importStockCsv(h.ctx, csv)
    expect(result).toEqual({
      total: 6,
      applied: 2,
      errors: [
        { line: 3, message: 'unknown sku "NOPE"' },
        { line: 4, message: 'unknown location "Nowhere"' },
        { line: 5, message: 'location name "twin" is not unique; use its id' },
        { line: 7, message: `unknown sku "'=HYPERLINK(1)"` },
      ],
    })
    expect(h.onHand("loc_main")).toBe(12)
    expect(h.onHand("loc_b")).toBe(4)
  })

  it("overwrites existing on-hand absolutely and honours the access check", async () => {
    const h = await seeded()
    await importStockCsv(h.ctx, "sku,location,on_hand\nMUG-1,loc_main,9")
    await importStockCsv(h.ctx, "sku,location,on_hand\nMUG-1,loc_main,3")
    expect(h.onHand("loc_main")).toBe(3)
    const denied = await importStockCsv(h.ctx, "sku,location,on_hand\nMUG-1,loc_main,50", () =>
      Promise.resolve(false),
    )
    expect(denied.applied).toBe(0)
    expect(denied.errors[0]?.line).toBe(2)
    expect(h.onHand("loc_main")).toBe(3)
  })
})
