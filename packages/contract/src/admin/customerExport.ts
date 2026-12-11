import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { customerDataExportSchema } from "../shared/customerExport"

// Admin customer data export (right of access): one customer's personal data, audited per call.

export const adminCustomersExportData = adminProcedure("customers:read_pii")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "Export one customer's personal data (profile, addresses, orders with lines, returns, consents) as JSON; each export is audited.",
    }),
  )
  .input(z.object({ id: z.string().min(1).max(64) }))
  .output(customerDataExportSchema)
