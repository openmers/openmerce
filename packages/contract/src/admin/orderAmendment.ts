import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Order amendment preview (07-siparis §4): line-level diff, totals, stock and blockers. Nothing is written.

const id = z.string().min(1).max(64)

export const orderAmendmentEditSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("quantity"),
    lineId: id,
    quantity: z.number().int().min(1).max(1_000_000),
  }),
  z.object({ kind: z.literal("remove"), lineId: id }),
  z.object({
    kind: z.literal("add"),
    variantId: id,
    quantity: z.number().int().min(1).max(1_000_000),
  }),
])

const amendmentLinePrices = z.object({
  quantity: z.number().int(),
  unitPriceNet: z.number().int(),
  unitPriceGross: z.number().int(),
})
const amendmentSplit = z.object({
  net: z.number().int(),
  tax: z.number().int(),
  gross: z.number().int(),
})
const amendmentBlockerSchema = z.object({
  code: z.enum([
    "ORDER_NOT_PLACED",
    "LINE_NOT_FOUND",
    "UNKNOWN_VARIANT",
    "INVALID_QUANTITY",
    "LINE_SHIPPED",
    "BELOW_SHIPPED",
    "ORDER_HAS_DISCOUNTS",
    "TOTAL_BELOW_HELD",
    "ADD_MULTI_UNIT",
    "INSUFFICIENT_STOCK",
    "LINE_HAS_DOWNLOADS",
    "MULTIPLE_TAX_ROWS",
    "LINE_FULFILLED",
    "LINE_MULTI_UNIT",
    "STOCK_NOT_RESERVED",
    "RESERVATION_INSUFFICIENT",
  ]),
  lineId: z.string().optional(),
  variantId: z.string().optional(),
  state: z.string().optional(),
  quantity: z.number().int().optional(),
  shippedQuantity: z.number().int().optional(),
})

export const orderAmendmentPreviewSchema = z.object({
  currency: z.string(),
  state: z.string(),
  /** `orders.updated_at`; send it back as `expectedVersion` when applying. */
  version: z.number().int(),
  lines: z.array(
    z.object({
      lineId: z.string().nullable(),
      variantId: z.string(),
      name: z.string(),
      sku: z.string().nullable(),
      change: z.enum(["unchanged", "increased", "decreased", "removed", "added"]),
      before: amendmentLinePrices.nullable(),
      after: amendmentLinePrices.nullable(),
      beforeAmount: amendmentSplit.nullable(),
      afterAmount: amendmentSplit.nullable(),
    }),
  ),
  totals: z.object({ before: amendmentSplit, after: amendmentSplit }),
  stockDelta: z.array(z.object({ variantId: z.string(), units: z.number().int() })),
  blockers: z.array(amendmentBlockerSchema),
})

/** Permission is `orders:write`, but the tool risk is `read` because it changes nothing. */
export const adminOrdersAmendPreview = adminProcedure("orders:write")
  .meta(
    agentTool({
      risk: "read",
      summary: "Preview an order amendment: line diffs, totals, stock and blockers.",
    }),
  )
  .input(z.object({ id, edits: z.array(orderAmendmentEditSchema).min(1).max(100) }))
  .output(orderAmendmentPreviewSchema)

export const adminOrdersAmend = adminProcedure("orders:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Apply an order amendment: update lines, reserved stock and totals, guarded by version.",
    }),
  )
  .input(
    z.object({
      id,
      edits: z.array(orderAmendmentEditSchema).min(1).max(100),
      expectedVersion: z.number().int().min(0),
    }),
  )
  .output(
    z.object({
      applied: z.boolean(),
      version: z.number().int(),
      preview: orderAmendmentPreviewSchema,
    }),
  )
