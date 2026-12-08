import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"
import { returnStateSchema, returnSummarySchema, returnViewSchema } from "../shop/returns"

// Admin returns (10-kargo §3, roadmap 20): channel-scoped like orders; every write is audited in core.

const id = z.string().min(1).max(64)
const ok = z.literal(true)

export const adminReturnsList = adminProcedure("orders:read")
  .meta(
    agentTool({ risk: "read", summary: "List returns, newest first; filter by order and state." }),
  )
  .input(
    cursorInputSchema.extend({
      orderId: id.optional(),
      state: returnStateSchema.optional(),
    }),
  )
  .output(pageSchema(returnSummarySchema))

export const adminReturnsGet = adminProcedure("orders:read")
  .meta(agentTool({ risk: "read", summary: "Read one return with its lines." }))
  .input(z.object({ id }))
  .output(z.object({ return: returnViewSchema }))

export const adminReturnsApprove = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Approve a requested return." }))
  .input(z.object({ id }))
  .output(z.object({ ok }))

export const adminReturnsReject = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Reject a requested or approved return." }))
  .input(z.object({ id }))
  .output(z.object({ ok }))

/** Received restocks eligible lines by default; `restock` overrides the per-line decision. */
export const adminReturnsReceive = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Receive an approved return and restock its lines." }))
  .input(
    z.object({
      id,
      restock: z.array(z.object({ orderLineId: id, restockable: z.boolean() })).optional(),
    }),
  )
  .output(z.object({ ok }))

export const adminReturns = {
  list: adminReturnsList,
  get: adminReturnsGet,
  approve: adminReturnsApprove,
  reject: adminReturnsReject,
  receive: adminReturnsReceive,
}
