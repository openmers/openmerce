import { taxCategories, taxRates, zoneMembers, zones } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../platform"
import { newPublicId, PUBLIC_ID_PREFIXES } from "../ids"

/** One category of a country preset; `rateBp` is basis points (20% = 2000). */
export type TaxPresetCategory = {
  code: string
  name: string
  /** `null` = no rate is written (unknown country fallback). */
  rateBp: number | null
}

const standard = (rateBp: number | null): TaxPresetCategory => ({
  code: "standard",
  name: "Standard",
  rateBp,
})
const reduced = (rateBp: number): TaxPresetCategory => ({
  code: "reduced",
  name: "Reduced",
  rateBp,
})
const superReduced = (rateBp: number): TaxPresetCategory => ({
  code: "super_reduced",
  name: "Super reduced",
  rateBp,
})

/** Setup step 3 country presets (`08-isletme/07-kurulum-ve-tohum-veri` §2). */
const PRESETS: Record<string, readonly TaxPresetCategory[]> = {
  TR: [standard(2000), reduced(1000), superReduced(100)],
  DE: [standard(1900), reduced(700)],
  GB: [standard(2000), reduced(500)],
  FR: [standard(2000), reduced(550)],
  NL: [standard(2100), reduced(900)],
}

/** Countries whose published prices normally include tax (the setup default). */
const TAX_INCLUDED = new Set(["TR", "DE", "GB", "FR", "NL"])

/** Categories of a preset; unknown country → only `standard`, no zone/rate. */
export function taxPreset(country: string): readonly TaxPresetCategory[] {
  return (
    PRESETS[country.trim().toUpperCase()] ?? [
      // shortcut: no rates for countries without a preset, the admin adds them later
      { code: "standard", name: "Standard", rateBp: null },
    ]
  )
}

/** Setup default for the channel's `prices_include_tax`; unknown country → `false`. */
export function pricesIncludeTaxDefault(country: string | undefined): boolean {
  return country ? TAX_INCLUDED.has(country.trim().toUpperCase()) : false
}

function zoneIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${zones.id} FROM ${zones} WHERE ${zones.publicId} = ${publicId})`
}

function taxCategoryIdByCode(code: string): SQL {
  return sql`(SELECT ${taxCategories.id} FROM ${taxCategories} WHERE ${taxCategories.code} = ${code})`
}

/**
 * Statements for the setup tax step: a zone named after the country + its member, the preset
 * categories and their rates. Returned (not written) so it can join the setup `atomic()`.
 * Idempotent on category `code`: existing codes are skipped.
 */
export async function seedTaxPreset(
  p: Pick<Platform, "db">,
  country: string,
  now: number,
): Promise<AtomicStatement[]> {
  const countryCode = country.trim().toUpperCase()
  const preset = taxPreset(countryCode)
  const existingRows = await p.db.select({ code: taxCategories.code }).from(taxCategories)
  const existing = new Set(existingRows.map((row) => row.code))
  const missing = preset.filter((category) => !existing.has(category.code))
  if (missing.length === 0) return []

  const stmts: AtomicStatement[] = []
  const hasZone = Object.hasOwn(PRESETS, countryCode)
  let zoneId: SQL | null = null
  if (hasZone) {
    const zonePublicId = newPublicId(PUBLIC_ID_PREFIXES.zones)
    zoneId = zoneIdByPublicId(zonePublicId)
    stmts.push(
      p.db
        .insert(zones)
        .values({ publicId: zonePublicId, name: countryCode, createdAt: now, updatedAt: now })
        .toSQL(),
      p.db.insert(zoneMembers).values({ zoneId, country: countryCode }).toSQL(),
    )
  }

  for (const category of missing) {
    stmts.push(
      p.db
        .insert(taxCategories)
        .values({
          code: category.code,
          name: category.name,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: taxCategories.code })
        .toSQL(),
    )
    if (zoneId && category.rateBp !== null) {
      stmts.push(
        p.db
          .insert(taxRates)
          .values({
            publicId: newPublicId(PUBLIC_ID_PREFIXES.tax_rates),
            zoneId,
            taxCategoryId: taxCategoryIdByCode(category.code),
            customerGroupId: null,
            rateBp: category.rateBp,
            createdAt: now,
            updatedAt: now,
          })
          .toSQL(),
      )
    }
  }
  return stmts
}
