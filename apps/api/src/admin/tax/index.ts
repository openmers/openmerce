import {
  applyTaxPreset,
  loadTaxConfig,
  seedTaxPreset,
  setTaxRate,
  TAX_PRESET_CODES,
  TAX_PRESETS,
  TAX_PRESETS_REVIEWED,
  TaxError,
  taxPreset,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"

const codes: readonly string[] = TAX_PRESET_CODES
const rank = (code: string) => (codes.includes(code) ? codes.indexOf(code) : codes.length)

/**
 * `admin.tax.categories.list`: categories with zone rates from the in-memory config.
 * Existing installs may have no categories; seed the unknown-country fallback once on first read.
 */
const listTaxCategoriesRoute = base.admin.tax.categories.list.handler(async ({ context }) => {
  let config = await loadTaxConfig(context.platform)
  if (config.categories.length === 0) {
    // shortcut: stores set up before this change have no categories; the fallback is saved on first read.
    await context.platform.atomic(await seedTaxPreset(context.platform, "", context.now))
    config = await loadTaxConfig(context.platform)
  }
  const zoneNames = new Map(config.zones.map((zone) => [zone.id, zone.name]))
  const zonePublicIds = new Map(config.zones.map((zone) => [zone.id, zone.publicId]))
  return {
    // Preset codes first in rate order (standard → super reduced), custom categories after.
    items: [...config.categories]
      .sort((a, b) => rank(a.code) - rank(b.code))
      .map((category) => ({
        code: category.code,
        name: category.name,
        rates: config.rates
          .filter((rate) => rate.taxCategoryId === category.id)
          .map((rate) => ({
            zone: zoneNames.get(rate.zoneId) ?? "",
            zoneId: zonePublicIds.get(rate.zoneId) ?? "",
            rateBp: rate.rateBp,
          })),
      })),
    zones: [...config.zones]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((zone) => ({ id: zone.publicId, name: zone.name })),
  }
})

const listTaxPresetsRoute = base.admin.tax.presets.list.handler(async () => ({
  reviewed: TAX_PRESETS_REVIEWED,
  items: Object.keys(TAX_PRESETS)
    .sort()
    .map((country) => ({
      country,
      pricesIncludeTax: TAX_PRESETS[country]?.pricesIncludeTax ?? false,
      rates: taxPreset(country).flatMap((category) =>
        category.rateBp === null ? [] : [{ code: category.code, rateBp: category.rateBp }],
      ),
    })),
}))

const applyTaxPresetRoute = base.admin.tax.presets.use.handler(async ({ input, context }) => {
  try {
    const { statements, ...summary } = await applyTaxPreset(
      context.platform,
      input.country,
      context.now,
    )
    await context.platform.atomic(statements)
    return summary
  } catch (error) {
    if (error instanceof TaxError) throw new ORPCError(error.code, { message: error.message })
    throw error
  }
})

const setTaxRateRoute = base.admin.tax.rates.set.handler(async ({ input, context }) => {
  try {
    const { statements, change } = await setTaxRate(
      context.platform,
      { zonePublicId: input.zoneId, categoryCode: input.categoryCode, rateBp: input.rateBp },
      context.now,
    )
    await context.platform.atomic(statements)
    return { change }
  } catch (error) {
    if (error instanceof TaxError) throw new ORPCError(error.code, { message: error.message })
    throw error
  }
})

export const taxRouter = {
  categories: { list: listTaxCategoriesRoute },
  presets: { list: listTaxPresetsRoute, use: applyTaxPresetRoute },
  rates: { set: setTaxRateRoute },
}
