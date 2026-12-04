import { taxCategories, taxRates, zoneMembers, zones } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { applyTaxPreset } from "./applyTaxPreset"
import { TAX_PRESETS } from "./presetData"
import { pricesIncludeTaxDefault, seedTaxPreset, taxPreset } from "./presets"
import { TaxError } from "./types"

const NOW = 1_700_000_000_000

async function apply(p: ReturnType<typeof sqlitePlatform>, country: string) {
  const result = await applyTaxPreset(p, country, NOW)
  await p.atomic(result.statements)
  return result
}

async function zonedRates(p: ReturnType<typeof sqlitePlatform>) {
  const zoneRows = await p.db.select({ id: zones.id, name: zones.name }).from(zones)
  const categoryRows = await p.db
    .select({ id: taxCategories.id, code: taxCategories.code })
    .from(taxCategories)
  const rateRows = await p.db.select().from(taxRates)
  return Object.fromEntries(
    zoneRows.map((zone) => [
      zone.name,
      rateRows
        .filter((rate) => rate.zoneId === zone.id)
        .map((rate) => [
          categoryRows.find((category) => category.id === rate.taxCategoryId)?.code,
          rate.rateBp,
        ])
        .sort(),
    ]),
  )
}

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

  it("reads the shared table: FR has four categories and every preset has standard", () => {
    expect(taxPreset("FR").map((category) => category.rateBp)).toEqual([2000, 1000, 550, 210])
    for (const country of Object.keys(TAX_PRESETS)) {
      expect(
        taxPreset(country).some((category) => category.code === "standard"),
        country,
      ).toBe(true)
    }
  })

  it("prices include tax defaults for preset countries only", () => {
    expect(["TR", "DE", "GB", "FR", "NL"].every(pricesIncludeTaxDefault)).toBe(true)
    expect(pricesIncludeTaxDefault("US")).toBe(false)
    expect(pricesIncludeTaxDefault(undefined)).toBe(false)
  })

  it("applies a preset twice; the second run is unchanged", async () => {
    const p = sqlitePlatform(getDb())
    const first = await apply(p, "TR")
    expect(first).toMatchObject({ zone: "TR", created: 3, updated: 0, unchanged: 0 })
    expect(await zonedRates(p)).toEqual({
      TR: [
        ["reduced", 1000],
        ["standard", 2000],
        ["super_reduced", 100],
      ],
    })

    const second = await apply(p, "TR")
    expect(second).toMatchObject({ zone: "TR", created: 0, updated: 0, unchanged: 3 })
  })

  it("updates a rate changed in the database", async () => {
    const p = sqlitePlatform(getDb())
    await apply(p, "TR")
    const categories = await p.db.select().from(taxCategories)
    const standardId = categories.find((category) => category.code === "standard")?.id
    const [standard] = await p.db
      .select()
      .from(taxRates)
      .where(eq(taxRates.taxCategoryId, standardId ?? 0))
    await p.db
      .update(taxRates)
      .set({ rateBp: 9999 })
      .where(eq(taxRates.id, standard?.id ?? 0))

    const result = await apply(p, "TR")
    expect(result).toMatchObject({ zone: "TR", created: 0, updated: 1, unchanged: 2 })
    const [updated] = await p.db
      .select()
      .from(taxRates)
      .where(eq(taxRates.id, standard?.id ?? 0))
    expect(updated?.rateBp).toBe(2000)
  })

  it("applies a second country without touching the first zone", async () => {
    const p = sqlitePlatform(getDb())
    await apply(p, "TR")
    const result = await apply(p, "DE")
    expect(result).toMatchObject({ zone: "DE", created: 2, updated: 0, unchanged: 0 })
    expect(await zonedRates(p)).toEqual({
      TR: [
        ["reduced", 1000],
        ["standard", 2000],
        ["super_reduced", 100],
      ],
      DE: [
        ["reduced", 700],
        ["standard", 1900],
      ],
    })
    const members = await p.db.select().from(zoneMembers)
    expect(members.filter((member) => member.country === "DE")).toHaveLength(1)
  })

  it("rejects a country without a preset", async () => {
    const p = sqlitePlatform(getDb())
    await expect(applyTaxPreset(p, "US", NOW)).rejects.toBeInstanceOf(TaxError)
  })
})
