import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"
import {
  returnKindSchema,
  returnShipmentStatusSchema,
  returnStateSchema,
  returnSummarySchema,
  returnViewSchema,
} from "../shop/returns"

// Admin returns (10-kargo §3, roadmap 20): channel-scoped like orders; every write is audited in core.

const id = z.string().min(1).max(64)
const ok = z.literal(true)

/** Per-channel return settings with their defaults; one object keeps the shape flat for clients. */
export const returnSettingsSchema = z.object({
  maxDays: z.number().int().min(1).max(365),
  description: z.string().max(4000),
  customerCanRequest: z.boolean(),
  autoApprove: z.boolean(),
})

export const adminReturnsSettingsGet = adminProcedure("settings:read")
  .meta(agentTool({ risk: "read", summary: "Read the current channel's return settings." }))
  .output(returnSettingsSchema)

export const adminReturnsSettingsUpdate = adminProcedure("settings:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Update the current channel's return window, text and request policy.",
    }),
  )
  .input(returnSettingsSchema.partial())
  .output(returnSettingsSchema)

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
  .output(pageSchema(returnSummarySchema.extend({ orderNumber: z.string() })))

export const adminReturnsGet = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "Read one return with its lines. When manualRefund is set, pay it back outside the system and record it with the payments refund tool using idempotencyKey return:<returnId>:<paymentId>.",
    }),
  )
  .input(z.object({ id }))
  .output(
    z.object({
      return: returnViewSchema,
      manualRefund: z.object({ paymentId: z.string(), amount: z.number().int() }).nullable(),
    }),
  )

export const adminReturnsApprove = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Approve a requested return." }))
  .input(z.object({ id }))
  .output(z.object({ ok }))

const noticeChannelSchema = z.enum(["form", "email", "written"])

/**
 * Admin-initiated return: runs the same core flow as the shop but as a merchant, so the customer
 * window and request setting do not apply. `autoApprove` approves it right after creation.
 */
export const adminReturnsCreate = adminProcedure("orders:write")
  .meta(
    agentTool({ risk: "write", summary: "Open a return for a customer without the shop window." }),
  )
  .input(
    z.object({
      orderId: id,
      lines: z
        .array(
          z.object({
            orderLineId: id,
            quantity: z.number().int().min(1),
            restockable: z.boolean().optional(),
          }),
        )
        .min(1),
      kind: returnKindSchema,
      reason: z.string().trim().max(500).optional(),
      noticeChannel: noticeChannelSchema.optional(),
      autoApprove: z.boolean().optional(),
    }),
  )
  .output(z.object({ id: z.string() }))

export const adminReturnsReject = adminProcedure("orders:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Reject a requested or approved return; the optional reason is e-mailed to the customer.",
    }),
  )
  .input(z.object({ id, reason: z.string().trim().max(1000).optional() }))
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

/** The seller-paid return shipment, filled by hand; its status moves awaiting → shipped → delivered. */
export const adminReturnsSetShipment = adminProcedure("orders:write")
  .meta(
    agentTool({ risk: "write", summary: "Record the return shipment's code, carrier and status." }),
  )
  .input(
    z.object({
      id,
      returnCode: z.string().trim().max(120).optional(),
      carrier: z.string().trim().max(120).optional(),
      trackingNumber: z.string().trim().max(120).optional(),
      status: returnShipmentStatusSchema,
    }),
  )
  .output(z.object({ ok }))

export const adminReturns = {
  settings: { get: adminReturnsSettingsGet, update: adminReturnsSettingsUpdate },
  list: adminReturnsList,
  get: adminReturnsGet,
  create: adminReturnsCreate,
  approve: adminReturnsApprove,
  reject: adminReturnsReject,
  receive: adminReturnsReceive,
  setShipment: adminReturnsSetShipment,
}
