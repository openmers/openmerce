import { describe, expect, it } from "vitest"
import { indexMigrations } from "./indexMigrations"
import { validateApps } from "./validateApps"

describe("validateApps", () => {
  it("reports prefix, requires and compatibility problems", () => {
    const apps = [
      {
        id: "loyalty",
        compatibility: ">=1.0.0",
        tables: ["bia_loyalty_points", "orders_x"],
        requires: ["ghost"],
      },
      { id: "reviews", compatibility: ">=9.0.0" },
    ]
    expect(validateApps(apps, "1.2.0")).toHaveLength(3)
    expect(validateApps([{ id: "reviews", compatibility: "^1.0.0" }], "1.2.0")).toEqual([])
  })
})

describe("indexMigrations", () => {
  it("builds one index per field and rejects unsafe names", () => {
    expect(indexMigrations("products", ["sku"])).toEqual([
      "CREATE INDEX IF NOT EXISTS idx_products_cf_sku ON products (json_extract(custom_fields, '$.sku'));",
    ])
    expect(() => indexMigrations("products", ["a'); DROP"])).toThrow()
  })
})
