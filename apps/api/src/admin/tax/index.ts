import { contract } from "@openmers/contract"
import {
  applyTaxPreset,
  loadTaxConfig,
  seedTaxPreset,
  setTaxRate,
  TAX_PRESET_CODES,
  TAX_PRESETS,
  TAX_PRESETS_REVIEWED,
  taxPreset,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const categoriesList = fromContract(contract.admin.tax.categories.list)
const presetsList = fromContract(contract.admin.tax.presets.list)
const presetsUse = fromContract(contract.admin.tax.presets.use)
const ratesSet = fromContract(contract.admin.tax.rates.set)

const codes: readonly string[] = TAX_PRESET_CODES
const rank = (code: string) => (codes.includes(code) ? codes.indexOf(code) : codes.length)

/**
 * Admin tax (`/rpc/admin/tax/*`): categories with zone rates, built-in presets and one rate write.
 * Existing installs may have no categories; the unknown-country fallback is seeded on first read.
 */
export const taxRoutes = new Hono<RpcEnv>()
  .post("/categories/list", categoriesList.guard, categoriesList.input, async (c) => {
    const platform = c.var.rpc.platform
    let config = await loadTaxConfig(platform)
    if (config.categories.length === 0) {
      await platform.atomic(await seedTaxPreset(platform, "", c.var.rpc.now))
      config = await loadTaxConfig(platform)
    }
    const zoneNames = new Map(config.zones.map((zone) => [zone.id, zone.name]))
    const zonePublicIds = new Map(config.zones.map((zone) => [zone.id, zone.publicId]))
    return c.json(
      {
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
      },
      200,
    )
  })
  .post("/presets/list", presetsList.guard, presetsList.input, async (c) =>
    c.json(
      {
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
      },
      200,
    ),
  )
  .post("/presets/use", presetsUse.guard, presetsUse.input, async (c) => {
    const { statements, ...summary } = await applyTaxPreset(
      c.var.rpc.platform,
      c.req.valid("json").country,
      c.var.rpc.now,
    )
    await c.var.rpc.platform.atomic(statements)
    return c.json(summary, 200)
  })
  .post("/rates/set", ratesSet.guard, ratesSet.input, async (c) => {
    const input = c.req.valid("json")
    const { statements, change } = await setTaxRate(
      c.var.rpc.platform,
      { zonePublicId: input.zoneId, categoryCode: input.categoryCode, rateBp: input.rateBp },
      c.var.rpc.now,
    )
    await c.var.rpc.platform.atomic(statements)
    return c.json({ change }, 200)
  })
