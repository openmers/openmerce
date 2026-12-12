import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { pageSchema } from "../shared/pagination"
import { orderCursorInput, orderSummarySchema, orderViewSchema } from "../shop/orders"
import { adminOrdersAmend, adminOrdersAmendPreview } from "./orderAmendment"
import { adminOrdersEntitlementsList } from "./orderEntitlements"

export * from "./orderAmendment"
export * from "./orderEntitlements"

// Admin orders and payments (07-siparis, 06-odeme §5): channel-scoped, every write audited.
// Payment actions use `orders:write` (no separate payments permission in the dictionary).

const id = z.string().min(1).max(64)
const ok = z.literal(true)

export const adminOrdersList = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "List orders, newest first; filter by state and placed-at range (from/to epoch ms), or search by order number or customer e-mail.",
    }),
  )
  .input(
    orderCursorInput
      .extend({
        state: z.enum(["placed", "completed", "cancelled"]).optional(),
        personalized: z.boolean().optional(),
        /** Order number prefix, or customer e-mail substring when the admin may read PII. */
        q: z.string().trim().max(100).optional(),
        /** Placed-at range in epoch ms: `from` inclusive, `to` exclusive. */
        from: z.number().int().min(0).optional(),
        to: z.number().int().min(0).optional(),
      })
      .refine((v) => v.from === undefined || v.to === undefined || v.from <= v.to, {
        message: "from must not be after to",
        path: ["from"],
      }),
  )
  .output(pageSchema(orderSummarySchema))

/** A refused capture/release/pending event whose payment method differs from the checkout's. */
export const methodMismatchSchema = z.object({
  reservation: z.string(),
  event: z.enum(["capture", "release", "pending"]),
  method: z.string(),
  reservationMethod: z.string(),
  reference: z.string().nullable(),
  amount: z.number().int().nullable(),
  currency: z.string().nullable(),
  at: z.number().int(),
})

export const adminOrdersGet = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Read one order with its lines, payments and payment method mismatch warnings.",
    }),
  )
  .input(z.object({ id }))
  .output(z.object({ order: orderViewSchema, paymentWarnings: z.array(methodMismatchSchema) }))

/** Cancellation has its own endpoint (stock release + refunds). */
export const adminOrdersTransition = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Mark an order as completed." }))
  .input(z.object({ id, to: z.literal("completed") }))
  .output(z.object({ ok }))

export const adminOrdersCancel = adminProcedure("orders:write")
  .meta(agentTool({ risk: "money", summary: "Cancel an order, release stock and refund." }))
  .input(z.object({ id, reason: z.string().trim().max(500).optional() }))
  .output(
    z.object({
      ok,
      refunds: z.array(z.object({ id: z.string(), state: z.string() })),
      /** Payments whose refund could not be started: refund them manually. */
      failedRefunds: z.array(z.object({ paymentId: z.string(), error: z.string() })),
    }),
  )

export const adminPaymentsCapture = adminProcedure("orders:write")
  .meta(agentTool({ risk: "money", summary: "Capture an authorized payment." }))
  .input(z.object({ id, amount: z.number().int().min(1).optional() }))
  .output(z.object({ ok, state: z.string() }))

/** Same `idempotencyKey` = same refund (double click); also passed to the provider. */
export const adminPaymentsRefund = adminProcedure("orders:write")
  .meta(agentTool({ risk: "money", summary: "Refund a payment, fully or in part." }))
  .input(
    z.object({
      id,
      amount: z.number().int().min(1),
      idempotencyKey: z.string().min(8).max(128),
      reason: z.string().trim().max(500).optional(),
    }),
  )
  .output(z.object({ refund: z.string(), state: z.string() }))

/** Bank transfer received: settles the pending reservation; repeating returns the same order. */
export const adminPaymentsConfirmTransfer = adminProcedure("orders:write")
  .meta(
    agentTool({
      risk: "money",
      summary: "Confirm a bank transfer and settle its reserved order.",
    }),
  )
  .input(z.object({ reservation: id }))
  .output(z.object({ order: z.string(), number: z.string(), created: z.boolean() }))

export const pendingTransferSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  amount: z.number().int(),
  currency: z.string(),
  created: z.number().int(),
  expires: z.number().int(),
})

/** Manual-transfer reservations still waiting for money, newest first. */
export const adminPaymentsPendingTransfers = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List bank-transfer reservations waiting for confirmation.",
    }),
  )
  .output(z.object({ items: z.array(pendingTransferSchema) }))

/** Refused events of another method whose checkout never became an order, newest first. */
export const adminPaymentsMethodMismatches = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List refused payment events whose method differs from a checkout without an order.",
    }),
  )
  .output(z.object({ items: z.array(methodMismatchSchema) }))

const noteId = z.number().int().positive()
const noteBody = z.string().trim().min(1).max(5000)

export const orderNoteSchema = z.object({
  id: noteId,
  body: z.string(),
  /** `customer` notes are written by the buyer at checkout; `internal` by an admin. */
  visibility: z.enum(["internal", "customer"]),
  pinned: z.boolean(),
  authorId: z.number().int(),
  authorName: z.string(),
  createdAt: z.number().int(),
  editedAt: z.number().int().nullable(),
  /** Author + 15-minute window, resolved per request so the panel only offers a valid edit. */
  editable: z.boolean(),
})

export const adminOrdersNotesList = adminProcedure("orders:read")
  .meta(agentTool({ risk: "read", summary: "List an order's internal notes, pinned first." }))
  .input(z.object({ orderId: id }))
  .output(z.object({ items: z.array(orderNoteSchema) }))

export const adminOrdersNotesAdd = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Add an internal note to an order." }))
  .input(z.object({ orderId: id, body: noteBody }))
  .output(z.object({ note: orderNoteSchema }))

export const adminOrdersNotesEdit = adminProcedure("orders:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Edit an internal note (author only, within 15 minutes).",
    }),
  )
  .input(z.object({ orderId: id, id: noteId, body: noteBody }))
  .output(z.object({ note: orderNoteSchema }))

export const adminOrdersNotesDelete = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Soft-delete an internal note." }))
  .input(z.object({ orderId: id, id: noteId }))
  .output(z.object({ ok }))

export const adminOrdersNotesPin = adminProcedure("orders:write")
  .meta(agentTool({ risk: "write", summary: "Toggle whether an internal note is pinned." }))
  .input(z.object({ orderId: id, id: noteId }))
  .output(z.object({ note: orderNoteSchema }))

export const orderStepSchema = z.object({
  id: z.string(),
  kind: z.string(),
  topic: z.string(),
  status: z.enum(["pending", "sending", "sent", "failed", "dead"]),
  attempts: z.number().int(),
  lastError: z.string().nullable(),
  nextAttemptAt: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

/** Outbox steps of one order (invoice, label, notification); never the payload body. */
export const adminOrdersSteps = adminProcedure("orders:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List an order's outbox steps (invoice, label, notification) without payloads.",
    }),
  )
  .input(z.object({ id }))
  .output(z.object({ items: z.array(orderStepSchema) }))

export const adminOrdersNotes = {
  list: adminOrdersNotesList,
  add: adminOrdersNotesAdd,
  edit: adminOrdersNotesEdit,
  delete: adminOrdersNotesDelete,
  pin: adminOrdersNotesPin,
}

export const adminOrders = {
  list: adminOrdersList,
  get: adminOrdersGet,
  transition: adminOrdersTransition,
  cancel: adminOrdersCancel,
  steps: adminOrdersSteps,
  amendPreview: adminOrdersAmendPreview,
  amend: adminOrdersAmend,
  notes: adminOrdersNotes,
  entitlements: { list: adminOrdersEntitlementsList },
}

export const adminPayments = {
  capture: adminPaymentsCapture,
  refund: adminPaymentsRefund,
  confirmTransfer: adminPaymentsConfirmTransfer,
  pendingTransfers: adminPaymentsPendingTransfers,
  methodMismatches: adminPaymentsMethodMismatches,
}
