import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

const categorySchema = z.object({
  code: z.string(),
  name: z.string(),
  rates: z.array(z.object({ zone: z.string(), rateBp: z.number().int() })),
})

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
  .output(z.object({ items: z.array(categorySchema) }))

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

export const adminTax = {
  categories: { list: adminTaxCategoriesList },
  presets: { list: adminTaxPresetsList, use: adminTaxPresetsApply },
}
