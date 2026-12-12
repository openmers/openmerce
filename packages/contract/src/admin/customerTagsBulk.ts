import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { BULK_MAX_RECORDS } from "../shared/bulk"

// Bulk customer tagging (11-musteriler): one tag added to or removed from many customers at once.

const count = z.number().int().nonnegative()

export const adminCustomersTagsBulk = adminProcedure("customers:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Add or remove one tag on up to 500 customers (idempotent); returns changed/unchanged/missing/skipped counts.",
    }),
  )
  .input(
    z.object({
      tag: z.string().trim().min(1).max(40),
      action: z.enum(["add", "remove"]),
      customerIds: z.array(z.string().min(1).max(64)).min(1).max(BULK_MAX_RECORDS),
    }),
  )
  .output(z.object({ changed: count, unchanged: count, missing: count, skipped: count }))
