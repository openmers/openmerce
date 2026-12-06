import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { bulkInput, bulkResults } from "../shared/bulk"
import { productCreateInputSchema, productRefSchema, writeResultSchema } from "./productSchemas"

// Bulk catalog writes (07-istemciler/05-agentic-builder §4): one request, one result per entry, so the
// agent does not make 500 single calls. Each entry runs the same single-product core function.

/** `admin.products.createMany`: up to 500 drafts in one request, one result per entry. */
export const adminProductsCreateMany = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Create up to 500 draft products in one call; per-entry results.",
    }),
  )
  .input(bulkInput(productCreateInputSchema))
  .output(bulkResults(writeResultSchema))

/** `admin.products.deleteMany`: up to 500 soft deletes in one request, one result per entry. */
export const adminProductsDeleteMany = adminProcedure("products:delete")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Delete up to 500 products and their variants; per-entry results.",
    }),
  )
  .input(bulkInput(productRefSchema))
  .output(bulkResults(writeResultSchema))

/** One upsert entry's value: what happened and which product it hit. */
export const productUpsertResultSchema = z.object({
  status: z.enum(["created", "updated", "unchanged"]),
  publicId: z.string(),
  version: z.number().int(),
})

/**
 * `admin.products.upsertMany`: up to 500 idempotent upserts keyed by the first variant's SKU; an
 * unchanged entry writes nothing, so the same import can run twice.
 */
export const adminProductsUpsertMany = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Upsert up to 500 products by primary variant SKU; per-entry created/updated/unchanged results.",
    }),
  )
  .input(bulkInput(productCreateInputSchema))
  .output(bulkResults(productUpsertResultSchema))
