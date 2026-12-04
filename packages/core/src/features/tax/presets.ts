import { taxCategories, taxRates, zoneMembers, zones } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../platform"
import { newPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import {
  TAX_PRESET_CATEGORY_NAMES,
  TAX_PRESET_CODES,
  TAX_PRESETS,
  type TaxPreset,
} from "./presetData"

/** One category of a country preset; `rateBp` is basis points (20% = 2000). */
export type TaxPresetCategory = {
  code: string
  name: string
  /** `null` = no rate is written (unknown country fallback). */
  rateBp: number | null
}

function presetCategories(rates: TaxPreset["rates"]): TaxPresetCategory[] {
  return TAX_PRESET_CODES.flatMap((code) => {
    const rateBp = rates[code]
    return rateBp === undefined ? [] : [{ code, name: TAX_PRESET_CATEGORY_NAMES[code], rateBp }]
  })
}

/** Categories of a preset; unknown country → only `standard`, no zone/rate. */
export function taxPreset(country: string): readonly TaxPresetCategory[] {
  const preset = TAX_PRESETS[country.trim().toUpperCase()]
  if (!preset) return [{ code: "standard", name: "Standard", rateBp: null }]
  return presetCategories(preset.rates)
}

/** Setup default for the channel's `prices_include_tax`; unknown country → `false`. */
export function pricesIncludeTaxDefault(country: string | undefined): boolean {
  if (!country) return false
  return TAX_PRESETS[country.trim().toUpperCase()]?.pricesIncludeTax ?? false
}

/** Countries offered by the setup and admin preset pickers, sorted by ISO code. */
export function taxPresetCountries(): { country: string; pricesIncludeTax: boolean }[] {
  return Object.keys(TAX_PRESETS)
    .sort()
    .map((country) => ({
      country,
      pricesIncludeTax: TAX_PRESETS[country]?.pricesIncludeTax ?? false,
    }))
}

export function zoneIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${zones.id} FROM ${zones} WHERE ${zones.publicId} = ${publicId})`
}

export function taxCategoryIdByCode(code: string): SQL {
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
  const hasZone = Object.hasOwn(TAX_PRESETS, countryCode)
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
