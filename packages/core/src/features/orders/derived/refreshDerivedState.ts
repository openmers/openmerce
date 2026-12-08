import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../platform"
// direct file import: the payments index re-exports the webhook, which imports checkout, which
// imports this feature (index-to-index cycle)
import { paymentStatusSql } from "../../payments/state/derivePaymentState"

/**
 * Recomputes the cached `orders.payment_status` (07-siparis §2) from `payments`. Append it to the
 * `atomic()` of every payment/refund write, after those writes; it is idempotent. The fulfillment
 * column has its own derivation below.
 */
export function refreshDerivedState(orderId: number | SQL, now: number): AtomicStatement {
  return sqlStatement(sql`UPDATE "orders" SET "payment_status" = ${paymentStatusSql(orderId)},
      "updated_at" = ${now} WHERE "id" = ${orderId}`)
}

/**
 * Cached `orders.fulfillment_status` (10-kargo §2) from non-cancelled fulfillments: no rows →
 * `unfulfilled`; every order line covered → `fulfilled` (or `delivered` when all are delivered);
 * otherwise `partially_fulfilled`. `returned` belongs to the returns flow.
 */
export function fulfillmentStatusSql(orderId: number | SQL): SQL {
  const open = sql`SELECT 1 FROM "fulfillments" f WHERE f."order_id" = ${orderId} AND f."state" <> 'cancelled'`
  const covered = sql`SELECT 1 FROM "order_lines" l WHERE l."order_id" = ${orderId}
    AND l."quantity" > coalesce((SELECT sum(fl."quantity") FROM "fulfillment_lines" fl
      JOIN "fulfillments" f ON f."id" = fl."fulfillment_id"
      WHERE fl."order_line_id" = l."id" AND f."state" <> 'cancelled'), 0)`
  const undelivered = sql`SELECT 1 FROM "fulfillments" f WHERE f."order_id" = ${orderId}
    AND f."state" NOT IN ('cancelled', 'delivered')`
  return sql`(SELECT CASE
    WHEN NOT EXISTS (${open}) THEN 'unfulfilled'
    WHEN NOT EXISTS (${covered}) THEN
      CASE WHEN NOT EXISTS (${undelivered}) THEN 'delivered' ELSE 'fulfilled' END
    ELSE 'partially_fulfilled' END)`
}

/** Recomputes the cached `orders.fulfillment_status`; append after a fulfillment write. */
export function refreshFulfillmentState(
  orderId: number | SQL,
  now: number,
  when?: SQL,
): AtomicStatement {
  const guard = when ? sql` AND (${when})` : sql``
  return sqlStatement(sql`UPDATE "orders"
    SET "fulfillment_status" = ${fulfillmentStatusSql(orderId)}, "updated_at" = ${now}
    WHERE "id" = ${orderId}${guard}`)
}
