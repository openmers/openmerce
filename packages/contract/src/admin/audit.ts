import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin audit log read (06-guvenlik-ve-yetki "Audit log"): newest first, scoped to the active channel.
// `before`/`after` are deliberately not exposed here; they may hold customer PII.

const actorTypeSchema = z.enum(["admin", "app", "apiKey", "agent", "system"])

const auditItemSchema = z.object({
  id: z.string(),
  createdAt: z.number().int(),
  actor: z.object({
    type: actorTypeSchema,
    id: z.number().int().nullable(),
    name: z.string().nullable(),
  }),
  action: z.string(),
  entityType: z.string().nullable(),
  entityPublicId: z.string().nullable(),
  channelId: z.number().int().nullable(),
})

const auditListInput = cursorInputSchema.extend({
  action: z.string().min(1).max(120).optional(),
  entityType: z.string().min(1).max(120).optional(),
})

/** `admin.audit.list`: immutable `audit_log` rows, `seq` descending (`audit:read`). */
export const adminAuditList = adminProcedure("audit:read")
  .meta(agentTool({ risk: "read", summary: "List audit log rows for the active channel." }))
  .input(auditListInput)
  .output(pageSchema(auditItemSchema))

export const adminAudit = { list: adminAuditList }
