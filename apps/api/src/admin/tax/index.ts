import { contract } from "@openmers/contract"
import {
  applyTaxPreset,
  auditStatement,
  externalTaxEnabled,
  loadTaxConfig,
  seedTaxPreset,
  setExternalTaxEnabled,
  setTaxRate,
  TAX_PRESET_CODES,
  TAX_PRESETS,
  TAX_PRESETS_REVIEWED,
  taxPreset,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { auditActorOf } from "../auditActor"
import { assertGlobalAccess } from "../globalAccess"

const categoriesList = fromContract(contract.admin.tax.categories.list)
const externalGet = guardOf(contract.admin.tax.external.get)
const externalUpdate = fromContract(contract.admin.tax.external.update)
const presetsList = fromContract(contract.admin.tax.presets.list)
const presetsUse = fromContract(contract.admin.tax.presets.use)
const ratesSet = fromContract(contract.admin.tax.rates.set)

const codes: readonly string[] = TAX_PRESET_CODES
const rank = (code: string) => (codes.includes(code) ? codes.indexOf(code) : codes.length)

/** `{ code: rateBp }` of the preset changes, for the audit row. */
const rateMap = (
  changes: { code: string; before: number | null; after: number }[],
  side: "before" | "after",
) => Object.fromEntries(changes.map((change) => [change.code, change[side]]))

/**
 * Admin tax (`/rpc/admin/tax/*`): categories with zone rates, built-in presets and one rate write.
 * Existing installs may have no categories; the unknown-country fallback is seeded on first read.
 */
export const taxRoutes = new Hono<RpcEnv>()
  .post("/external/get", externalGet, async (c) => {
    const rpc = c.var.rpc
    const config = await rpc.commerce.get(rpc.now)
    return c.json(
      {
        enabled: await externalTaxEnabled(rpc.platform.db, rpc.ctx.channel.id),
        configured: config.externalTax !== undefined,
      },
      200,
    )
  })
  .post("/external/update", externalUpdate.guard, externalUpdate.input, async (c) => {
    const rpc = c.var.rpc
    const enabled = await setExternalTaxEnabled(
      {
        platform: rpc.platform,
        channelId: rpc.ctx.channel.id,
        now: rpc.now,
        actor: auditActorOf(rpc.ctx.actor),
      },
      c.req.valid("json").enabled,
    )
    const config = await rpc.commerce.get(rpc.now)
    return c.json({ enabled, configured: config.externalTax !== undefined }, 200)
  })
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
    const rpc = c.var.rpc
    // Zones and rates are shared by every channel.
    assertGlobalAccess(rpc, contract.admin.tax.presets.use)
    const country = c.req.valid("json").country
    const { statements, changes, ...summary } = await applyTaxPreset(rpc.platform, country, rpc.now)
    if (statements.length === 0) return c.json(summary, 200)
    const audit = auditStatement(
      rpc.platform.db,
      {
        actor: auditActorOf(rpc.ctx.actor),
        action: "tax:preset_apply",
        entityType: "tax_zone",
        channelId: rpc.ctx.channel.id,
        before: { country, zone: summary.zone, rates: rateMap(changes, "before") },
        after: { country, zone: summary.zone, rates: rateMap(changes, "after") },
        requestId: rpc.ctx.requestId,
      },
      rpc.now,
    )
    await rpc.platform.atomic([...statements, audit])
    return c.json(summary, 200)
  })
  .post("/rates/set", ratesSet.guard, ratesSet.input, async (c) => {
    const rpc = c.var.rpc
    assertGlobalAccess(rpc, contract.admin.tax.rates.set)
    const input = c.req.valid("json")
    const { statements, change, before } = await setTaxRate(
      rpc.platform,
      { zonePublicId: input.zoneId, categoryCode: input.categoryCode, rateBp: input.rateBp },
      rpc.now,
    )
    if (change === "unchanged") return c.json({ change }, 200)
    const rate = { zoneId: input.zoneId, categoryCode: input.categoryCode }
    const audit = auditStatement(
      rpc.platform.db,
      {
        actor: auditActorOf(rpc.ctx.actor),
        action: "tax:rate_set",
        entityType: "tax_rate",
        channelId: rpc.ctx.channel.id,
        before: { ...rate, rateBp: before },
        after: { ...rate, rateBp: input.rateBp },
        requestId: rpc.ctx.requestId,
      },
      rpc.now,
    )
    await rpc.platform.atomic([...statements, audit])
    return c.json({ change }, 200)
  })
