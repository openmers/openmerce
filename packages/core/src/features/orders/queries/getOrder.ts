import { orders } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../auth"
import { returnableQuantitySql } from "./returnableSql"

export type OrderLineView = {
  publicId: string
  name: string
  sku: string | null
  quantity: number
  /** Delivered minus quantities on non-rejected returns; the shop form's max. */
  returnableQuantity: number
  unitPriceNet: number
  unitPriceGross: number
  personalization: Record<string, unknown> | null
}

export type OrderPaymentView = {
  publicId: string
  amount: number
  currency: string
  state: string
  refunded: number
}

/** Customer-visible shipment summary; internal ids stay out. */
export type OrderFulfillmentView = {
  state: string
  carrier: string | null
  trackingNumber: string | null
  deliveredAt: number | null
}

export type OrderView = {
  publicId: string
  number: string
  state: string
  paymentStatus: string
  fulfillmentStatus: string
  currency: string
  subtotalNet: number
  taxTotal: number
  totalGross: number
  discountTotal: number
  shippingTotal: number
  stockException: boolean
  hasPersonalization: boolean
  placedAt: number
  /** Order language; documents fall back to `en`. */
  lang: string
  /** Address snapshot copied at checkout; `null` when the order has no shipping address. */
  shippingAddress: Record<string, unknown> | null
  lines: OrderLineView[]
  payments: OrderPaymentView[]
  fulfillments: OrderFulfillmentView[]
}

export type GetOrderInput = {
  orderPublicId: string
  channelId: number
  /** Shop: the session customer; another customer's order reads as missing. */
  customerId?: number
  /** Admin record-level policy; absent for the shop/guest read. */
  scope?: CompiledScope
}

const json = (v: unknown) =>
  typeof v === "string" ? (JSON.parse(v) as Record<string, unknown>) : null

/**
 * Order detail in one `batch` (order, lines, payments). Every query carries the same channel (and
 * customer) filter, so an order outside it is `null`, never a partial read.
 */
export async function getOrder(
  p: Pick<Platform, "batch">,
  input: GetOrderInput,
): Promise<OrderView | null> {
  const owner =
    input.customerId === undefined ? sql`1 = 1` : sql`"orders"."customer_id" = ${input.customerId}`
  const filters = sql`"orders"."public_id" = ${input.orderPublicId}
    AND "orders"."channel_id" = ${input.channelId} AND ${owner}`
  const where = withScope(input.scope ?? allowAllScope(), {
    table: orders,
    where: filters,
  }).where
  const [rows = [], lines = [], payments = [], fulfillments = []] = await p.batch([
    sqlStatement(sql`SELECT "orders".* FROM "orders" WHERE ${where ?? sql`1 = 1`}`),
    sqlStatement(sql`SELECT l."public_id", l."name", l."sku", l."quantity",
        l."unit_price_net", l."unit_price_gross", l."personalization",
        ${returnableQuantitySql} AS "returnable"
      FROM "order_lines" l JOIN "orders" ON "orders"."id" = l."order_id"
      WHERE ${where ?? sql`1 = 1`} ORDER BY l."id"`),
    sqlStatement(sql`SELECT p."public_id", p."amount", p."currency", p."state",
        p."refunded_amount" + p."external_refunded_amount" AS "refunded"
      FROM "payments" p JOIN "orders" ON "orders"."id" = p."order_id"
      WHERE ${where ?? sql`1 = 1`} ORDER BY p."id"`),
    sqlStatement(sql`SELECT f."state", f."carrier", f."tracking_number", f."delivered_at"
      FROM "fulfillments" f JOIN "orders" ON "orders"."id" = f."order_id"
      WHERE ${where ?? sql`1 = 1`} ORDER BY f."id"`),
  ])
  const o = rows[0]
  if (!o) return null
  return {
    publicId: String(o.public_id),
    number: String(o.number),
    state: String(o.state),
    paymentStatus: String(o.payment_status),
    fulfillmentStatus: String(o.fulfillment_status),
    currency: String(o.currency),
    subtotalNet: Number(o.subtotal_net),
    taxTotal: Number(o.tax_total),
    totalGross: Number(o.total_gross),
    discountTotal: Number(o.discount_total),
    shippingTotal: Number(o.shipping_total),
    stockException: Number(o.stock_exception) === 1,
    hasPersonalization: Number(o.has_personalization) === 1,
    placedAt: Number(o.placed_at),
    lang: String(o.lang),
    shippingAddress: json(o.shipping_address),
    lines: lines.map((l) => ({
      publicId: String(l.public_id),
      name: String(l.name),
      sku: l.sku == null ? null : String(l.sku),
      quantity: Number(l.quantity),
      returnableQuantity: Number(l.returnable),
      unitPriceNet: Number(l.unit_price_net),
      unitPriceGross: Number(l.unit_price_gross),
      personalization: json(l.personalization),
    })),
    payments: payments.map((r) => ({
      publicId: String(r.public_id),
      amount: Number(r.amount),
      currency: String(r.currency),
      state: String(r.state),
      refunded: Number(r.refunded),
    })),
    fulfillments: fulfillments.map((r) => ({
      state: String(r.state),
      carrier: r.carrier == null ? null : String(r.carrier),
      trackingNumber: r.tracking_number == null ? null : String(r.tracking_number),
      deliveredAt: r.delivered_at == null ? null : Number(r.delivered_at),
    })),
  }
}
