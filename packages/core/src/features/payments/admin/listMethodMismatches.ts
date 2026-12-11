import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
// direct file import: checkout's index re-exports the reconcile job, which imports payments
import { METHOD_MISMATCH_ACTION } from "../../checkout/settle/checkPayment"

/** A capture, release or pending event refused because its method differs from the checkout's. */
export type MethodMismatch = {
  /** Reservation public id the event named. */
  reservation: string
  event: "capture" | "release" | "pending"
  /** Method code that reported the event (its id when the method row is gone). */
  method: string
  /** Method code the reservation was checked out with. */
  reservationMethod: string
  reference: string | null
  /** Reported amount and currency; only captures carry them. */
  amount: number | null
  currency: string | null
  at: number
}

export type ListMethodMismatchesInput = {
  channelId: number
  /** The order's own mismatches; absent lists those whose reservation has no order. */
  orderPublicId?: string
  limit?: number
}

/**
 * Read-only view of the `payment:method_mismatch` audit rows of one channel, newest first. Nothing
 * here changes money: the events were already refused, an admin refunds or reconciles them by hand.
 */
export async function listMethodMismatches(
  p: Pick<Platform, "batch">,
  input: ListMethodMismatchesInput,
): Promise<MethodMismatch[]> {
  const order =
    input.orderPublicId === undefined
      ? sql`NOT EXISTS (SELECT 1 FROM "orders" o WHERE o."reservation_id" = r."id")`
      : sql`EXISTS (SELECT 1 FROM "orders" o WHERE o."reservation_id" = r."id"
          AND o."public_id" = ${input.orderPublicId})`
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT a."entity_public_id" AS "reservation", a."created_at",
        json_extract(a."after", '$.event') AS "event",
        json_extract(a."after", '$.reference') AS "reference",
        json_extract(a."after", '$.amount') AS "amount",
        json_extract(a."after", '$.currency') AS "currency",
        COALESCE(pm."code", json_extract(a."after", '$.method')) AS "method",
        COALESCE(rm."code", r."payment_method_id") AS "reservation_method"
      FROM "audit_log" a
      JOIN "checkout_reservations" r ON r."public_id" = a."entity_public_id"
      LEFT JOIN "payment_methods" pm ON pm."id" = json_extract(a."after", '$.method')
      LEFT JOIN "payment_methods" rm ON rm."id" = r."payment_method_id"
      WHERE a."action" = ${METHOD_MISMATCH_ACTION}
        AND a."channel_id" = ${input.channelId}
        AND ${order}
      ORDER BY a."created_at" DESC, a."seq" DESC
      LIMIT ${input.limit ?? 50}`),
  ])
  return rows.map((row) => ({
    reservation: String(row.reservation),
    event: row.event == null ? "capture" : (String(row.event) as "release" | "pending"),
    method: String(row.method),
    reservationMethod: String(row.reservation_method),
    reference: row.reference == null ? null : String(row.reference),
    amount: row.amount == null ? null : Number(row.amount),
    currency: row.currency == null ? null : String(row.currency),
    at: Number(row.created_at),
  }))
}
