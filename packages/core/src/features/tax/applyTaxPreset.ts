import { taxCategories, taxRates, zoneMembers, zones } from "@openmers/db"
import { eq, type SQL } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../platform"
import { newPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import { TAX_PRESETS } from "./presetData"
import { taxCategoryIdByCode, taxPreset, zoneIdByPublicId } from "./presets"
import { TaxError } from "./types"

export type ApplyTaxPresetResult = {
  /** Statements for one `atomic()` call. */
  statements: AtomicStatement[]
  zone: string
  created: number
  updated: number
  unchanged: number
  /** Rates the call will write, by category code; `before` is `null` for a new rate. */
  changes: { code: string; before: number | null; after: number }[]
}

/**
 * Statements that make the store's tax table match a country preset: find or create the zone whose
 * only member is that country, ensure the preset categories exist and upsert their zone rates.
 * Categories and rates outside the preset are left alone. Rates are compared before building, so
 * `created`/`updated`/`unchanged` describe what the `atomic()` call will actually change.
 */
export async function applyTaxPreset(
  p: Pick<Platform, "db">,
  country: string,
  now: number,
): Promise<ApplyTaxPresetResult> {
  const countryCode = country.trim().toUpperCase()
  if (!Object.hasOwn(TAX_PRESETS, countryCode)) {
    throw new TaxError("INVALID_INPUT", `no tax preset for ${countryCode}`)
  }
  const preset = taxPreset(countryCode)
  const [zoneRows, memberRows, categoryRows, rateRows] = await Promise.all([
    p.db.select({ id: zones.id, name: zones.name }).from(zones).orderBy(zones.id),
    p.db
      .select({
        zoneId: zoneMembers.zoneId,
        country: zoneMembers.country,
        region: zoneMembers.region,
      })
      .from(zoneMembers),
    p.db.select({ id: taxCategories.id, code: taxCategories.code }).from(taxCategories),
    p.db
      .select({
        id: taxRates.id,
        zoneId: taxRates.zoneId,
        taxCategoryId: taxRates.taxCategoryId,
        customerGroupId: taxRates.customerGroupId,
        rateBp: taxRates.rateBp,
      })
      .from(taxRates),
  ])

  const membersByZone = new Map<number, { country: string; region: string | null }[]>()
  for (const member of memberRows) {
    const list = membersByZone.get(member.zoneId) ?? []
    list.push({ country: member.country, region: member.region })
    membersByZone.set(member.zoneId, list)
  }
  const existingZone = zoneRows.find((zone) => {
    const members = membersByZone.get(zone.id) ?? []
    return (
      members.length === 1 && members[0]?.country === countryCode && members[0]?.region === null
    )
  })

  const statements: AtomicStatement[] = []
  const zoneName = existingZone?.name ?? countryCode
  let zoneId: number | SQL
  if (existingZone) {
    zoneId = existingZone.id
  } else {
    const zonePublicId = newPublicId(PUBLIC_ID_PREFIXES.zones)
    zoneId = zoneIdByPublicId(zonePublicId)
    statements.push(
      p.db
        .insert(zones)
        .values({ publicId: zonePublicId, name: zoneName, createdAt: now, updatedAt: now })
        .toSQL(),
      p.db.insert(zoneMembers).values({ zoneId, country: countryCode }).toSQL(),
    )
  }

  const categoryIdByCode = new Map(categoryRows.map((row) => [row.code, row.id]))
  for (const category of preset) {
    if (categoryIdByCode.has(category.code)) continue
    statements.push(
      p.db
        .insert(taxCategories)
        .values({ code: category.code, name: category.name, createdAt: now, updatedAt: now })
        .onConflictDoNothing({ target: taxCategories.code })
        .toSQL(),
    )
  }

  const currentRateByCategory = new Map<number, (typeof rateRows)[number]>()
  if (existingZone) {
    for (const rate of rateRows) {
      if (rate.zoneId === existingZone.id && rate.customerGroupId === null) {
        currentRateByCategory.set(rate.taxCategoryId, rate)
      }
    }
  }

  let created = 0
  let updated = 0
  let unchanged = 0
  const changes: ApplyTaxPresetResult["changes"] = []
  for (const category of preset) {
    if (category.rateBp === null) continue
    const categoryId = categoryIdByCode.get(category.code)
    const current = categoryId === undefined ? undefined : currentRateByCategory.get(categoryId)
    if (!current) {
      created += 1
      changes.push({ code: category.code, before: null, after: category.rateBp })
      statements.push(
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
    } else if (current.rateBp === category.rateBp) {
      unchanged += 1
    } else {
      updated += 1
      changes.push({ code: category.code, before: current.rateBp, after: category.rateBp })
      statements.push(
        p.db
          .update(taxRates)
          .set({ rateBp: category.rateBp, updatedAt: now })
          .where(eq(taxRates.id, current.id))
          .toSQL(),
      )
    }
  }

  return { statements, zone: zoneName, created, updated, unchanged, changes }
}
