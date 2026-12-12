import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Admin system status (roadmap 53.10): app version, migration bookkeeping and outbox queue counts.
// Read-only; no host names, paths, environment values or error messages leave this procedure.

const outboxCountsSchema = z.object({
  pending: z.number().int(),
  failed: z.number().int(),
  dead: z.number().int(),
})

/** `admin.system.status`: version, migrations and outbox counts for the active channel (`audit:read`). */
export const adminSystemStatus = adminProcedure("audit:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Read the app version, migration state and outbox queue counts.",
    }),
  )
  .output(
    z.object({
      version: z.string(),
      migrations: z.object({
        applied: z.number().int(),
        latest: z.string().nullable(),
        check: z.object({
          status: z.enum(["ok", "pending", "unknown"]),
          pending: z.number().int(),
        }),
      }),
      outbox: outboxCountsSchema,
      backup: z.enum(["configured", "missing", "disabled"]),
      time: z.number().int(),
    }),
  )

export const adminSystem = { status: adminSystemStatus }
