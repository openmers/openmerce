import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

const categorySchema = z.object({
  code: z.string(),
  name: z.string(),
  rates: z.array(z.object({ zone: z.string(), zoneId: z.string(), rateBp: z.number().int() })),
})

const zoneSchema = z.object({ id: z.string(), name: z.string() })

const rateChangeSchema = z.enum(["created", "updated", "deleted", "unchanged"])

const presetSchema = z.object({
  country: z.string(),
  pricesIncludeTax: z.boolean(),
  rates: z.array(z.object({ code: z.string(), rateBp: z.number().int() })),
})

/** `admin.tax.categories.list`: tax categories with their zone rates; a `code` is the product variant key. */
export const adminTaxCategoriesList = adminProcedure("products:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List tax categories and their rates; use a code as taxCategoryCode.",
    }),
  )
  .input(z.object({}))
  .output(z.object({ items: z.array(categorySchema), zones: z.array(zoneSchema) }))

/** `admin.tax.presets.list`: built-in country presets and their reviewed starting rates. */
export const adminTaxPresetsList = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List countries with a built-in tax preset and their rates.",
    }),
  )
  .input(z.object({}))
  .output(z.object({ reviewed: z.string(), items: z.array(presetSchema) }))

/** `admin.tax.presets.use`: creates or updates one country's zone and preset rates. */
export const adminTaxPresetsApply = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "money",
      summary:
        "Apply a country's tax preset: creates or updates that country's tax zone and rates.",
    }),
  )
  .input(z.object({ country: z.string().regex(/^[A-Z]{2}$/) }))
  .output(
    z.object({
      zone: z.string(),
      created: z.number().int(),
      updated: z.number().int(),
      unchanged: z.number().int(),
    }),
  )

/** `admin.tax.rates.set`: sets or clears one zone/category rate for customers without a group. */
export const adminTaxRatesSet = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "money",
      summary: "Set or clear one tax rate for a zone and category (basis points, 20% = 2000).",
    }),
  )
  .input(
    z.object({
      zoneId: z.string().min(1).max(64),
      categoryCode: z.string().min(1).max(64),
      rateBp: z.number().int().min(0).max(10000).nullable(),
    }),
  )
  .output(z.object({ change: rateChangeSchema }))

/** Whether external tax is on for this channel and whether the server has a provider configured. */
const externalTaxStateSchema = z.object({
  enabled: z.boolean(),
  configured: z.boolean(),
})

/** `admin.tax.external.get`: channel opt-in flag plus the server provider state. */
export const adminTaxExternalGet = adminProcedure("settings:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Read whether external tax is on for this channel and configured on the server.",
    }),
  )
  .output(externalTaxStateSchema)

/** `admin.tax.external.update`: turns the channel's external tax opt-in on or off. */
export const adminTaxExternalUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Turn external tax on or off for the current channel.",
    }),
  )
  .input(z.object({ enabled: z.boolean() }))
  .output(externalTaxStateSchema)

export const adminTax = {
  categories: { list: adminTaxCategoriesList },
  external: { get: adminTaxExternalGet, update: adminTaxExternalUpdate },
  presets: { list: adminTaxPresetsList, use: adminTaxPresetsApply },
  rates: { set: adminTaxRatesSet },
}
