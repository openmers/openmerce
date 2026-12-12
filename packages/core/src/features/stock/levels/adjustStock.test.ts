import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { adjustStock } from "./adjustStock"

const NOW = 1_700_000_000_000

// Minimal channel + tracked variant + warehouse (same shape as listStockLevels.test.ts).
function seed(db: Database.Database) {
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
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  run(
    `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
     VALUES ('var_1', ?, 'SKU-1', ?, ?, ?)`,
    product,
    tax,
    NOW,
    NOW,
  )
  run(
    "INSERT INTO stock_locations (public_id, name, created_at, updated_at) VALUES ('loc_1', 'W', ?, ?)",
    NOW,
    NOW,
  )
  return channel
}

describeOnTargets("adjustStock", (getDb) => {
  const setup = () => {
    const db = getDb()
    const channel = seed(db)
    const ctx = {
      platform: sqlitePlatform(db),
      channel: { id: channel },
      actor: { type: "admin", id: 1, permissions: new Set(["stock:write"]) },
      now: NOW,
      requestId: "req_adj",
      lang: "en",
    } as unknown as Parameters<typeof adjustStock>[0]
    const level = () =>
      db
        .prepare(
          "SELECT on_hand, version FROM stock_levels WHERE variant_id = (SELECT id FROM product_variants WHERE public_id = 'var_1')",
        )
        .get() as { on_hand: number; version: number } | undefined
    const count = (table: string) =>
      db.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number
    return { db, ctx, level, count }
  }
  const input = (delta: number) => ({
    variantPublicId: "var_1",
    locationPublicId: "loc_1",
    delta,
    thresholds: { low: 2 },
  })

  it("rejects a zero or non-integer delta before writing", async () => {
    const { ctx, level } = setup()
    for (const delta of [0, 1.5, Number.NaN]) {
      await expect(adjustStock(ctx, input(delta))).rejects.toMatchObject({ code: "INVALID_INPUT" })
    }
    expect(level()).toBeUndefined()
  })

  it("opens the level at zero, applies the delta and writes movement + audit", async () => {
    const { db, ctx, level } = setup()
    await expect(adjustStock(ctx, input(5))).resolves.toEqual({ applied: true })
    expect(level()).toEqual({ on_hand: 5, version: 1 })
    expect(db.prepare("SELECT kind, quantity, units, ref_type FROM stock_movements").all()).toEqual(
      [{ kind: "adjustment", quantity: 5, units: 5, ref_type: "manual" }],
    )
    const audit = db
      .prepare("SELECT action, entity_type, request_id FROM audit_log WHERE entity_public_id = ?")
      .all("var_1")
    expect(audit).toEqual([
      { action: "stock:write", entity_type: "stock_level", request_id: "req_adj" },
    ])
  })

  it("never lets on-hand go negative and writes nothing on refusal", async () => {
    const { ctx, level, count } = setup()
    await adjustStock(ctx, input(3))
    const movements = count("stock_movements")
    const audits = count("audit_log")
    await expect(adjustStock(ctx, input(-4))).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(level()).toEqual({ on_hand: 3, version: 1 })
    expect(count("stock_movements")).toBe(movements)
    expect(count("audit_log")).toBe(audits)
    await adjustStock(ctx, input(-3))
    expect(level()).toEqual({ on_hand: 0, version: 2 })
  })

  it("reports an unknown variant or warehouse as NOT_FOUND", async () => {
    const { ctx } = setup()
    await expect(
      adjustStock(ctx, { ...input(1), variantPublicId: "var_missing" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(
      adjustStock(ctx, { ...input(1), locationPublicId: "loc_missing" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })
})
