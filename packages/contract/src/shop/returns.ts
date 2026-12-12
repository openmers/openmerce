import { z } from "zod"
import { procedure } from "../shared/procedure"

// Returns (10-kargo §3): a customer opens a return on their own order, a guest on the order its
// token opens; another customer's order, or a token for another order or channel, is 404. The shop always files the notice through the form channel; the timestamp is server time.

export const returnStateSchema = z.enum(["requested", "approved", "received", "rejected"])
export const returnKindSchema = z.enum(["withdrawal", "other"])
export const returnShipmentStatusSchema = z.enum(["awaiting", "shipped", "delivered"])

export const returnLineSchema = z.object({
  orderLineId: z.string(),
  quantity: z.number().int(),
  restockable: z.boolean(),
})

export const returnSummarySchema = z.object({
  id: z.string(),
  orderId: z.string(),
  state: returnStateSchema,
  kind: returnKindSchema,
  createdAt: z.number().int(),
  noticeAt: z.number().int().nullable(),
  /** The merchant's note on a rejected return; shown to the customer too. */
  rejectionReason: z.string().nullable(),
})

export const returnViewSchema = returnSummarySchema.extend({
  reason: z.string().nullable(),
  noticeChannel: z.string().nullable(),
  returnCode: z.string().nullable(),
  shipmentStatus: returnShipmentStatusSchema.nullable(),
  shipmentCarrier: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  lines: z.array(returnLineSchema),
})

const orderId = z.string().min(1).max(64)

// A guest's `otk_…` token (same bounds as `shop.orders.guest`; an `orderId` sent with it must be the
// token's order), or the signed-in customer's own order id.
const orderRef = z.union([
  z.object({ token: z.string().min(5).max(200), orderId: orderId.optional() }),
  z.object({ orderId }),
])

/** Storefront-safe subset of the channel return settings; admin-only flags are never exposed. */
export const shopReturnSettingsSchema = z.object({
  maxDays: z.number().int(),
  description: z.string(),
  customerCanRequest: z.boolean(),
})

export const shopReturns = {
  request: procedure
    .input(
      z.intersection(
        orderRef,
        z.object({
          lines: z
            .array(
              z.object({
                orderLineId: z.string().min(1).max(64),
                quantity: z.number().int().min(1),
              }),
            )
            .min(1),
          kind: returnKindSchema,
          reason: z.string().trim().max(500).optional(),
        }),
      ),
    )
    .output(z.object({ id: z.string() })),
  list: procedure.input(orderRef).output(z.object({ items: z.array(returnSummarySchema) })),
  /** Window, policy text and whether the customer may open a return. */
  settings: procedure.output(shopReturnSettingsSchema),
}
