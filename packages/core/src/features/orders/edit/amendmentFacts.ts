import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import type { StockLine } from "../../stock"

/** Write-side facts of one stored order line (internal ids, never exposed). */
export type LineFacts = {
  variantId: number
  locationId: number | null
  unitFactor: number
  baseVariantId: number | null
  taxRows: number
  /** `fulfillment_lines` rows in any state; a referenced line cannot be deleted. */
  fulfillmentRows: number
  /** Download entitlements granted for the line; such a line cannot be deleted. */
  entitlementRows: number
}

export type VariantFacts = {
  id: number
  trackInventory: boolean
  unitFactor: number
  baseVariantId: number | null
}

export type AmendmentFacts = {
  orderId: number
  version: number
  totalGross: number
  /** This request already wrote its `orders:amend` audit row. */
  replayed: boolean
  stockException: boolean
  reservationId: number
  /** Reservation snapshot allocation; order cancellation releases exactly this. */
  allocation: StockLine[]
  /** Stock re-reserved under the order by a late settlement. */
  heldByOrder: boolean
  adjustments: number
  /** Money already held: settled minus refunded plus open authorizations. */
  held: number
  lines: Map<string, LineFacts>
  variants: Map<string, VariantFacts>
  /** Sellable stock of the added and already ordered variants in the channel's locations, priority order. */
  locations: { variantId: number; locationId: number; sellable: number }[]
}

const nullableNumber = (value: unknown) => (value == null ? null : Number(value))

/** Reads what `applyAmendment` needs beyond the preview; `null` for a missing order. */
export async function loadAmendmentFacts(
  platform: Pick<Platform, "batch">,
  input: { orderPublicId: string; channelId: number; requestId: string; addIds: string[] },
): Promise<AmendmentFacts | null> {
  const orderId = sql`(SELECT "id" FROM "orders" WHERE "public_id" = ${input.orderPublicId}
    AND "channel_id" = ${input.channelId})`
  const ids = sql.join(
    (input.addIds.length > 0 ? input.addIds : [""]).map((id) => sql`${id}`),
    sql`, `,
  )
  const [orderRows = [], lineRows = [], paymentRows = [], variantRows = [], stockRows = []] =
    await platform.batch([
      sqlStatement(sql`SELECT o."id", o."updated_at", o."total_gross", o."stock_exception",
          o."reservation_id", r."snapshot",
          (SELECT count(*) FROM "order_adjustments" a WHERE a."order_id" = o."id") AS "adjustments",
          EXISTS (SELECT 1 FROM "stock_movements" m WHERE m."ref_type" = 'order'
            AND m."ref_id" = o."id" AND m."kind" = 'reservation') AS "held_by_order",
          EXISTS (SELECT 1 FROM "audit_log" WHERE "request_id" = ${input.requestId}
            AND "action" = 'orders:amend' AND "entity_public_id" = o."public_id") AS "replayed"
        FROM "orders" o LEFT JOIN "checkout_reservations" r ON r."id" = o."reservation_id"
        WHERE o."id" = ${orderId}`),
      sqlStatement(sql`SELECT l."public_id", l."variant_id", l."location_id",
          v."unit_factor", v."base_variant_id",
          (SELECT count(*) FROM "order_tax_lines" t WHERE t."order_line_id" = l."id") AS "tax_rows",
          (SELECT count(*) FROM "fulfillment_lines" fl WHERE fl."order_line_id" = l."id")
            AS "fulfillment_rows",
          (SELECT count(*) FROM "digital_entitlements" e WHERE e."order_line_id" = l."id")
            AS "entitlement_rows"
        FROM "order_lines" l JOIN "product_variants" v ON v."id" = l."variant_id"
        WHERE l."order_id" = ${orderId}`),
      sqlStatement(sql`SELECT "state", "amount" - "refunded_amount" - "external_refunded_amount"
          AS "remaining"
        FROM "payments" WHERE "order_id" = ${orderId} AND "state" IN ('settled', 'authorized')`),
      sqlStatement(sql`SELECT "id", "public_id", "track_inventory",
          "unit_factor", "base_variant_id"
        FROM "product_variants" WHERE "public_id" IN (${ids})`),
      sqlStatement(sql`SELECT s."variant_id", s."location_id",
          s."on_hand" - s."reserved" - s."safety" AS "sellable"
        FROM "stock_levels" s
        JOIN "channel_stock_locations" c
          ON c."location_id" = s."location_id" AND c."channel_id" = ${input.channelId}
        JOIN "product_variants" v ON v."id" = s."variant_id"
        WHERE v."public_id" IN (${ids}) OR s."variant_id" IN
          (SELECT "variant_id" FROM "order_lines" WHERE "order_id" = ${orderId})
        ORDER BY c."priority", s."location_id"`),
    ])
  const order = orderRows[0]
  if (!order) return null
  const snapshot = order.snapshot == null ? {} : JSON.parse(String(order.snapshot))
  return {
    orderId: Number(order.id),
    version: Number(order.updated_at),
    totalGross: Number(order.total_gross),
    replayed: Number(order.replayed) === 1,
    stockException: Number(order.stock_exception) === 1,
    reservationId: Number(order.reservation_id),
    allocation: (snapshot as { allocation?: StockLine[] }).allocation ?? [],
    heldByOrder: Number(order.held_by_order) === 1,
    adjustments: Number(order.adjustments),
    held: paymentRows.reduce((sum, payment) => sum + Number(payment.remaining), 0),
    lines: new Map(
      lineRows.map((row) => [
        String(row.public_id),
        {
          variantId: Number(row.variant_id),
          locationId: nullableNumber(row.location_id),
          unitFactor: Number(row.unit_factor) || 1,
          baseVariantId: nullableNumber(row.base_variant_id),
          taxRows: Number(row.tax_rows),
          fulfillmentRows: Number(row.fulfillment_rows),
          entitlementRows: Number(row.entitlement_rows),
        },
      ]),
    ),
    variants: new Map(
      variantRows.map((row) => [
        String(row.public_id),
        {
          id: Number(row.id),
          trackInventory: Number(row.track_inventory) === 1,
          unitFactor: Number(row.unit_factor) || 1,
          baseVariantId: nullableNumber(row.base_variant_id),
        },
      ]),
    ),
    locations: stockRows.map((row) => ({
      variantId: Number(row.variant_id),
      locationId: Number(row.location_id),
      sellable: Number(row.sellable),
    })),
  }
}
