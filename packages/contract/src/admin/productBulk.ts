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
