import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin dead-letter box (01-cekirdek-isletme `outbox`): `dead` rows are listed without payload bodies
// (they may carry customer data) and can be put back to `pending` by hand.

const deadItemSchema = z.object({
  id: z.string(),
  kind: z.string(),
  topic: z.string(),
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  updatedAt: z.number().int(),
})

/** `admin.outbox.listDead`: `dead` rows, newest first (`outbox:read`). */
export const adminOutboxListDead = adminProcedure("outbox:read")
  .meta(agentTool({ risk: "read", summary: "List outbox jobs that exhausted their retries." }))
  .input(cursorInputSchema)
  .output(pageSchema(deadItemSchema))

/** `admin.outbox.requeue`: a `dead` row back to `pending` with attempts 0 (`outbox:write`). */
export const adminOutboxRequeue = adminProcedure("outbox:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Put a dead outbox job back in the queue; its retry counter restarts.",
    }),
  )
  .input(z.object({ id: z.string().min(1).max(64) }))
  .output(z.object({ ok: z.literal(true) }))

export const adminOutbox = {
  listDead: adminOutboxListDead,
  requeue: adminOutboxRequeue,
}
