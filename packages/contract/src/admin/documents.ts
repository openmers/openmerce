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

export const adminDocuments = { get: adminDocumentsGet }
