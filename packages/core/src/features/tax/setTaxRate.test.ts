import { taxCategories, taxRates, zones } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { applyTaxPreset } from "./applyTaxPreset"
import { setTaxRate } from "./setTaxRate"

const NOW = 1_700_000_000_000

type P = ReturnType<typeof sqlitePlatform>

async function seed(p: P) {
  await p.atomic((await applyTaxPreset(p, "TR", NOW)).statements)
}

async function zonePublicId(p: P): Promise<string> {
  const [zone] = await p.db.select({ publicId: zones.publicId }).from(zones)
  return zone?.publicId ?? ""
}

async function standardRate(p: P) {
  const [category] = await p.db
    .select({ id: taxCategories.id })
    .from(taxCategories)
    .where(eq(taxCategories.code, "standard"))
  const [rate] = await p.db
    .select()
    .from(taxRates)
    .where(eq(taxRates.taxCategoryId, category?.id ?? 0))
  return rate
}

describeOnTargets("tax rates", (getDb) => {
  it("creates the rate when the zone and category have none", async () => {
    const p = sqlitePlatform(getDb())
    await seed(p)
    const [category] = await p.db
      .select({ id: taxCategories.id })
      .from(taxCategories)
      .where(eq(taxCategories.code, "standard"))
    await p.db.delete(taxRates).where(eq(taxRates.taxCategoryId, category?.id ?? 0))

    const result = await setTaxRate(
      p,
      { zonePublicId: await zonePublicId(p), categoryCode: "standard", rateBp: 2100 },
      NOW,
    )
    expect(result.change).toBe("created")
    await p.atomic(result.statements)
    expect((await standardRate(p))?.rateBp).toBe(2100)
  })

  it("updates an existing rate and its updated_at", async () => {
    const p = sqlitePlatform(getDb())
    await seed(p)
    const later = NOW + 1000
    const result = await setTaxRate(
      p,
      { zonePublicId: await zonePublicId(p), categoryCode: "standard", rateBp: 1800 },
      later,
    )
    expect(result.change).toBe("updated")
    await p.atomic(result.statements)
    expect(await standardRate(p)).toMatchObject({ rateBp: 1800, updatedAt: later })
  })

  it("returns unchanged and no statements for the same rate", async () => {
    const p = sqlitePlatform(getDb())
    await seed(p)
    const result = await setTaxRate(
      p,
      { zonePublicId: await zonePublicId(p), categoryCode: "standard", rateBp: 2000 },
      NOW,
    )
    expect(result).toEqual({ statements: [], change: "unchanged", before: 2000 })
  })

  it("deletes the rate on null and reports unchanged when it is already missing", async () => {
    const p = sqlitePlatform(getDb())
    await seed(p)
    const input = { zonePublicId: await zonePublicId(p), categoryCode: "standard", rateBp: null }
    const deleted = await setTaxRate(p, input, NOW)
    expect(deleted).toMatchObject({ change: "deleted", before: 2000 })
    await p.atomic(deleted.statements)
    expect(await standardRate(p)).toBeUndefined()
    expect(await setTaxRate(p, input, NOW)).toEqual({
      statements: [],
      change: "unchanged",
      before: null,
    })
  })

  it("rejects an unknown zone", async () => {
    const p = sqlitePlatform(getDb())
    await seed(p)
    await expect(
      setTaxRate(p, { zonePublicId: "zon_missing", categoryCode: "standard", rateBp: 2000 }, NOW),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("rejects an unknown category", async () => {
    const p = sqlitePlatform(getDb())
    await seed(p)
    await expect(
      setTaxRate(
        p,
        { zonePublicId: await zonePublicId(p), categoryCode: "nope", rateBp: 2000 },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("rejects a rate outside 0..10000 basis points", async () => {
    const p = sqlitePlatform(getDb())
    await seed(p)
    const zone = await zonePublicId(p)
    for (const rateBp of [-1, 10001, 5.5]) {
      await expect(
        setTaxRate(p, { zonePublicId: zone, categoryCode: "standard", rateBp }, NOW),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    }
  })
})
