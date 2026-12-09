import type Database from "better-sqlite3"
import { afterEach, describe, expect, it } from "vitest"
import { openTestDb } from "../sqlite"
import { seedProducts } from "./seedProducts"

const NOW = 1_700_000_000_000

/** Minimal channel row; `seedProducts` fills in the price list, stock location and tax category. */
function insertChannel(db: Database.Database): number {
  const row = db
    .prepare(
      `INSERT INTO channels
         (public_id, code, default_currency, currencies, default_lang, langs, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run("chn_0000000001", "seed", "USD", '["USD"]', "en", '["en"]', NOW, NOW)
  return Number(row.lastInsertRowid)
}

type ListingRow = { sku: string; amount: number; on_hand: number }

function listing(db: Database.Database): ListingRow[] {
  return db
    .prepare(
      `SELECT v.sku, p.amount, s.on_hand
         FROM product_variants v
         JOIN prices p ON p.variant_id = v.id
         JOIN stock_levels s ON s.variant_id = v.id
        ORDER BY v.sku`,
    )
    .all() as ListingRow[]
}

function rowCount(db: Database.Database, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }
  return Number(row.n)
}

const PRODUCT_TABLES = [
  "products",
  "product_translations",
  "product_variants",
  "prices",
  "stock_levels",
  "product_channels",
  "variant_channels",
] as const

describe("seedProducts", () => {
  const open: Database.Database[] = []
  const fresh = () => {
    const db = openTestDb()
    open.push(db)
    return db
  }

  afterEach(() => {
    for (const db of open.splice(0)) db.close()
  })

  it("is deterministic for the same seed and differs for another", () => {
    const first = fresh()
    const second = fresh()
    const different = fresh()

    const firstChannel = insertChannel(first)
    const secondChannel = insertChannel(second)
    const differentChannel = insertChannel(different)

    const firstResult = seedProducts(first, { channelId: firstChannel, count: 1_000, seed: 7 })
    seedProducts(second, { channelId: secondChannel, count: 1_000, seed: 7 })
    seedProducts(different, { channelId: differentChannel, count: 1_000, seed: 8 })

    expect(firstResult).toEqual({
      productCount: 1_000,
      firstSku: "SEED-00001",
      lastSku: "SEED-01000",
    })
    expect(listing(first)).toEqual(listing(second))
    expect(listing(first)).not.toEqual(listing(different))

    for (const table of PRODUCT_TABLES) expect(rowCount(first, table)).toBe(1_000)
  })
})
