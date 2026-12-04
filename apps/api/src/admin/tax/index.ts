import { loadTaxConfig, seedTaxPreset } from "@openmers/core"
import { base } from "../../orpc/base"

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
  return {
    items: config.categories.map((category) => ({
      code: category.code,
      name: category.name,
      rates: config.rates
        .filter((rate) => rate.taxCategoryId === category.id)
        .map((rate) => ({ zone: zoneNames.get(rate.zoneId) ?? "", rateBp: rate.rateBp })),
    })),
  }
})

export const taxRouter = { categories: { list: listTaxCategoriesRoute } }
