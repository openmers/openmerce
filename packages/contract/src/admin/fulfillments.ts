import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Admin shipments (10-kargo §2, roadmap 20): channel-scoped like orders; every write audited.

const id = z.string().min(1).max(64)
const ok = z.literal(true)

const fulfillmentView = z.object({
  id: z.string(),
  state: z.string(),
  kind: z.string(),
  carrier: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  trackingUrlTemplate: z.string().nullable(),
  deliveredAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  lines: z.array(z.object({ orderLineId: z.string(), quantity: z.number().int() })),
})

export const adminFulfillmentsList = adminProcedure("orders:read")
  .meta(agentTool({ risk: "read", summary: "List an order's shipments." }))
  .input(z.object({ orderId: id }))
  .output(z.object({ items: z.array(fulfillmentView) }))

export const adminFulfillmentsCreate = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Create a shipment for order lines." }))
  .input(
    z.object({
      orderId: id,
      lines: z.array(z.object({ orderLineId: id, quantity: z.number().int().min(1) })).min(1),
      carrier: z.string().trim().max(120).optional(),
      trackingNumber: z.string().trim().max(120).optional(),
    }),
  )
  .output(z.object({ id }))

export const adminFulfillmentsMarkShipped = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Mark a shipment as shipped." }))
  .input(
    z.object({
      id,
      carrier: z.string().trim().max(120).optional(),
      trackingNumber: z.string().trim().max(120).optional(),
    }),
  )
  .output(z.object({ ok }))

export const adminFulfillmentsMarkDelivered = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Mark a shipment as delivered." }))
  .input(z.object({ id }))
  .output(z.object({ ok }))

/** Pending → cancelled restores the committed stock; later states cannot be cancelled. */
export const adminFulfillmentsCancel = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Cancel a pending shipment and restore stock." }))
  .input(z.object({ id }))
  .output(z.object({ ok }))

export const adminFulfillments = {
  list: adminFulfillmentsList,
  create: adminFulfillmentsCreate,
  markShipped: adminFulfillmentsMarkShipped,
  markDelivered: adminFulfillmentsMarkDelivered,
  cancel: adminFulfillmentsCancel,
}
