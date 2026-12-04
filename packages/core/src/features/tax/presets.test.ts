import { taxCategories } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { pricesIncludeTaxDefault, seedTaxPreset, taxPreset } from "./presets"

const NOW = 1_700_000_000_000

describeOnTargets("tax presets", (getDb) => {
  it("seeds a country preset once; a second seed adds no duplicate categories", async () => {
    const p = sqlitePlatform(getDb())
    await p.atomic(await seedTaxPreset(p, "TR", NOW))
    expect(await seedTaxPreset(p, "TR", NOW)).toEqual([])
    const rows = await p.db.select({ code: taxCategories.code }).from(taxCategories)
    expect(rows.map((row) => row.code).sort()).toEqual(["reduced", "standard", "super_reduced"])
  })

  it("an unknown country gets only standard, with no rate", async () => {
    const p = sqlitePlatform(getDb())
    await p.atomic(await seedTaxPreset(p, "US", NOW))
    expect(taxPreset("US")).toEqual([{ code: "standard", name: "Standard", rateBp: null }])
    const rows = await p.db.select({ code: taxCategories.code }).from(taxCategories)
    expect(rows.map((row) => row.code)).toEqual(["standard"])
  })

  it("prices include tax defaults for the preset countries only", () => {
    expect(["TR", "DE", "GB", "FR", "NL"].every(pricesIncludeTaxDefault)).toBe(true)
    expect(pricesIncludeTaxDefault("US")).toBe(false)
    expect(pricesIncludeTaxDefault(undefined)).toBe(false)
  })
})
