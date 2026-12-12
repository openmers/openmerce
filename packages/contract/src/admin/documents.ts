import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

/** Printable core documents; the official invoice is an e-invoice app concern. */
export const documentKindSchema = z.enum(["order_summary", "packing_slip", "delivery_note"])

export const adminDocumentsGet = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "Render a printable order document (summary, packing slip or delivery note) as HTML.",
    }),
  )
  .input(z.object({ orderId: z.string().min(1).max(64), kind: documentKindSchema }))
  .output(
    z.object({ html: z.string(), filename: z.string(), version: z.number().int().positive() }),
  )

export const adminDocumentsBatch = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Render selected orders' packing slips as one printable HTML document.",
    }),
  )
  .input(z.object({ orderIds: z.array(z.string().min(1).max(64)).min(1).max(50) }))
  .output(z.object({ html: z.string() }))

export const adminDocumentsReturnLabel = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Render a printable return label (items, quantities, reason, status) as HTML.",
    }),
  )
  .input(z.object({ returnId: z.string().min(1).max(64) }))
  .output(z.object({ html: z.string(), filename: z.string() }))

export const adminDocuments = {
  get: adminDocumentsGet,
  batch: adminDocumentsBatch,
  returnLabel: adminDocumentsReturnLabel,
}
