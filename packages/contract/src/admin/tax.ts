import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

const categorySchema = z.object({
  code: z.string(),
  name: z.string(),
  rates: z.array(z.object({ zone: z.string(), rateBp: z.number().int() })),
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

export const adminTax = { categories: { list: adminTaxCategoriesList } }
