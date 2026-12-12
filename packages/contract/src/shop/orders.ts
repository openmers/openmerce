import { z } from "zod"
import { pageSchema } from "../shared/pagination"
import { procedure } from "../shared/procedure"

// Orders (07-siparis): shop sees only its own orders (another customer's is 404); a guest reads
// one order with the revocable `otk_…` token. RPC only, `no-store`; no internal ids.

const money = z.number().int()

export const orderRefSchema = z.object({ id: z.string(), number: z.string() })

export const orderSummarySchema = z.object({
  id: z.string(),
  number: z.string(),
  state: z.string(),
  paymentStatus: z.string(),
  fulfillmentStatus: z.string(),
  currency: z.string(),
  totalGross: money,
  hasPersonalization: z.boolean(),
  /** Checkout could not reserve stock; the order holds nothing. */
  stockException: z.boolean(),
  placedAt: z.number().int(),
})

export const orderViewSchema = orderSummarySchema.extend({
  subtotalNet: money,
  taxTotal: money,
  discountTotal: money,
  shippingTotal: money,
  lines: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sku: z.string().nullable(),
      quantity: z.number().int(),
      /** Delivered minus earlier non-rejected returns; the return form's max. */
      returnableQuantity: z.number().int(),
      unitPriceNet: money,
      unitPriceGross: money,
      personalization: z.record(z.string(), z.unknown()).nullable(),
      /** Field key → short-lived signed link of an uploaded personalization image. */
      images: z.record(z.string(), z.string()),
    }),
  ),
  payments: z.array(
    z.object({
      id: z.string(),
      amount: money,
      currency: z.string(),
      state: z.string(),
      refunded: money,
    }),
  ),
  fulfillments: z.array(
    z.object({
      state: z.string(),
      carrier: z.string().nullable(),
      trackingNumber: z.string().nullable(),
      deliveredAt: z.number().int().nullable(),
    }),
  ),
})

export const orderCursorInput = z.object({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.number().int().min(1).max(100).optional(),
})

export const shopOrders = {
  list: procedure.input(orderCursorInput).output(pageSchema(orderSummarySchema)),
  get: procedure
    .input(z.object({ id: z.string().min(1).max(64) }))
    .output(z.object({ order: orderViewSchema })),
  guest: procedure
    .input(z.object({ token: z.string().min(5).max(200) }))
    .output(z.object({ order: orderViewSchema })),
  /** Own unpaid, unshipped order only; another customer's is 404, a paid or shipped one 409. */
  cancel: procedure
    .input(z.object({ id: z.string().min(1).max(64) }))
    .output(z.object({ ok: z.literal(true) })),
  /** Printable order summary; shipping documents stay admin-only. */
  document: procedure
    .input(
      z.union([
        z.object({ id: z.string().min(1).max(64) }),
        z.object({ token: z.string().min(5).max(200) }),
      ]),
    )
    .output(z.object({ html: z.string(), filename: z.string(), version: z.number().int() })),
}
