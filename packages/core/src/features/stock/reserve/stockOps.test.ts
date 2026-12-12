import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import type { StockRef } from "../types"
import { commitStock, releaseStock, reserveStock } from "./stockOps"

const NOW = 1_700_000_000_000

// Two tracked variants + one warehouse (same shape as levels/adjustStock.test.ts).
function seed(db: Database.Database) {
  const run = (text: string, ...args: unknown[]) =>
    Number(db.prepare(text).run(...args).lastInsertRowid)
  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  const variant = (n: number) =>
    run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      `var_${n}`,
      product,
      `SKU-${n}`,
      tax,
      NOW,
      NOW,
    )
  const a = variant(1)
  const b = variant(2)
  const loc = run(
    "INSERT INTO stock_locations (public_id, name, created_at, updated_at) VALUES ('loc_1', 'W', ?, ?)",
    NOW,
    NOW,
  )
  return { a, b, loc }
}

describeOnTargets("stockOps", (getDb) => {
  const setup = () => {
    const db = getDb()
    const ids = seed(db)
    const p = sqlitePlatform(db)
    const stock = (variantId: number, onHand: number, safety = 0) =>
      db
        .prepare(
          `INSERT INTO stock_levels (variant_id, location_id, on_hand, safety, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(variantId, ids.loc, onHand, safety, NOW, NOW)
    const level = (variantId: number) =>
      db
        .prepare("SELECT on_hand, reserved FROM stock_levels WHERE variant_id = ?")
        .get(variantId) as { on_hand: number; reserved: number }
    const kinds = () =>
      db.prepare("SELECT kind, quantity FROM stock_movements ORDER BY id").all() as {
        kind: string
        quantity: number
      }[]
    const line = (variantId: number, quantity: number) => ({
      variantId,
      locationId: ids.loc,
      quantity,
    })
    return { db, p, ...ids, stock, level, kinds, line }
  }
  const ref: StockRef = { type: "reservation", id: 1 }

  it("reserves every line or none", async () => {
    const { p, a, b, stock, level, kinds, line } = setup()
    stock(a, 5)
    stock(b, 1)
    await expect(reserveStock(p, [line(a, 2), line(b, 2)], ref, NOW)).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    })
    expect(level(a)).toEqual({ on_hand: 5, reserved: 0 })
    expect(level(b)).toEqual({ on_hand: 1, reserved: 0 })
    expect(kinds()).toEqual([])
    await reserveStock(p, [line(a, 2), line(b, 1)], ref, NOW)
    expect(level(a)).toEqual({ on_hand: 5, reserved: 2 })
    expect(level(b)).toEqual({ on_hand: 1, reserved: 1 })
  })

  it("rejects a line whose level row does not exist", async () => {
    const { p, a, b, stock, level, line } = setup()
    stock(a, 5)
    await expect(reserveStock(p, [line(a, 1), line(b, 1)], ref, NOW)).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    })
    expect(level(a).reserved).toBe(0)
  })

  it("sums lines for the same variant and warehouse", async () => {
    const { p, a, stock, level, kinds, line } = setup()
    stock(a, 5)
    await expect(reserveStock(p, [line(a, 3), line(a, 3)], ref, NOW)).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    })
    await reserveStock(p, [line(a, 2), line(a, 3)], ref, NOW)
    expect(level(a)).toEqual({ on_hand: 5, reserved: 5 })
    expect(kinds()).toEqual([{ kind: "reservation", quantity: 5 }])
  })

  it("keeps the safety stock out of reach", async () => {
    const { p, a, stock, level, line } = setup()
    stock(a, 5, 2)
    await expect(reserveStock(p, [line(a, 4)], ref, NOW)).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    })
    await reserveStock(p, [line(a, 3)], ref, NOW)
    expect(level(a).reserved).toBe(3)
  })

  it("releases once; a second release returns false", async () => {
    const { p, a, stock, level, kinds, line } = setup()
    stock(a, 5)
    await reserveStock(p, [line(a, 2)], ref, NOW)
    await expect(releaseStock(p, [line(a, 2)], ref, NOW)).resolves.toBe(true)
    await expect(releaseStock(p, [line(a, 2)], ref, NOW)).resolves.toBe(false)
    expect(level(a)).toEqual({ on_hand: 5, reserved: 0 })
    expect(kinds()).toEqual([
      { kind: "reservation", quantity: 2 },
      { kind: "release", quantity: -2 },
    ])
    // Released reservations cannot be committed either.
    await expect(commitStock(p, [line(a, 2)], ref, NOW)).resolves.toBe(false)
  })

  it("commits a reservation once and lowers on-hand", async () => {
    const { p, a, stock, level, line } = setup()
    stock(a, 5)
    await reserveStock(p, [line(a, 2)], ref, NOW)
    await expect(commitStock(p, [line(a, 2)], ref, NOW)).resolves.toBe(true)
    await expect(commitStock(p, [line(a, 2)], ref, NOW)).resolves.toBe(false)
    await expect(releaseStock(p, [line(a, 2)], ref, NOW)).resolves.toBe(false)
    expect(level(a)).toEqual({ on_hand: 3, reserved: 0 })
  })

  it("returns false for commit or release without a reservation", async () => {
    const { p, a, stock, level, kinds, line } = setup()
    stock(a, 5)
    await expect(commitStock(p, [line(a, 1)], ref, NOW)).resolves.toBe(false)
    await expect(releaseStock(p, [line(a, 1)], ref, NOW)).resolves.toBe(false)
    // Another reference's reservation does not count.
    await reserveStock(p, [line(a, 1)], { type: "reservation", id: 2 }, NOW)
    await expect(commitStock(p, [line(a, 1)], ref, NOW)).resolves.toBe(false)
    expect(level(a)).toEqual({ on_hand: 5, reserved: 1 })
    expect(kinds()).toHaveLength(1)
  })

  // Intended: no per-reference guard (and no unique movement key), so a repeat adds a second
  // reservation. Callers stay idempotent on their own: checkout and late settlement reserve under a
  // freshly created reservation/order, and order amendments rely on this to top up an existing
  // reservation's variants (guarded by order version + request id).
  it("adds a second reservation for the same ref", async () => {
    const { p, a, stock, level, kinds, line } = setup()
    stock(a, 5)
    await reserveStock(p, [line(a, 2)], ref, NOW)
    await reserveStock(p, [line(a, 2)], ref, NOW)
    expect(level(a).reserved).toBe(4)
    expect(kinds()).toHaveLength(2)
  })

  // Current behaviour: the quantity is not matched against the reservation; a release larger than
  // `reserved` trips stock_levels_counts_ck and the batch rolls back.
  it("throws and rolls back when release exceeds reserved", async () => {
    const { p, a, stock, level, kinds, line } = setup()
    stock(a, 5)
    await reserveStock(p, [line(a, 2)], ref, NOW)
    await expect(releaseStock(p, [line(a, 3)], ref, NOW)).rejects.toThrow(
      /stock_levels_counts_ck|CHECK/,
    )
    expect(level(a)).toEqual({ on_hand: 5, reserved: 2 })
    expect(kinds()).toEqual([{ kind: "reservation", quantity: 2 }])
  })
})
