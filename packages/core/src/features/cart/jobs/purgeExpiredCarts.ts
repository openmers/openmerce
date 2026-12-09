import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"

/** At most this many carts per maintenance run; keeps the atomic batch small. */
export const PURGE_EXPIRED_CARTS_LIMIT = 200

export type PurgeExpiredCartsInput = {
  now: number
  limit?: number
}

/**
 * Carts eligible for deletion: `active` carts past `expires_at` with no checkout reservation,
 * order or payment attempt pointing at them. A reservation may already be released or expired but
 * is kept for its own retention window, so it still blocks the cart. `closed` and
 * `awaiting_approval` carts are left alone (abandoned carts are stale `active` ones; there is no
 * separate `abandoned` status). Oldest expiry first, bounded.
 */
function eligibleCartsSql(now: number, limit: number) {
  return sql`SELECT "id" FROM "carts" c
    WHERE c."status" = 'active' AND c."expires_at" < ${now}
      AND NOT EXISTS (SELECT 1 FROM "checkout_reservations" r WHERE r."cart_id" = c."id")
      AND NOT EXISTS (SELECT 1 FROM "orders" o
        JOIN "checkout_reservations" r ON o."reservation_id" = r."id" WHERE r."cart_id" = c."id")
      AND NOT EXISTS (SELECT 1 FROM "pending_payments" pp
        JOIN "checkout_reservations" r ON pp."reservation_id" = r."id" WHERE r."cart_id" = c."id")
    ORDER BY c."expires_at", c."id" LIMIT ${limit}`
}

/**
 * Hard-deletes expired carts nobody bought (05-sepet §4, `carts_expires_idx`). Lines go first in
 * the same atomic batch (personalization values live inline on the line); uploaded personalization
 * images are `media` rows owned by the cart and are removed together with their storage objects by
 * `sweepCartUploads` once the cart is gone. Returns the number of carts deleted.
 */
export async function purgeExpiredCarts(
  p: Pick<Platform, "atomic">,
  input: PurgeExpiredCartsInput,
): Promise<number> {
  const limit = input.limit ?? PURGE_EXPIRED_CARTS_LIMIT
  const eligible = eligibleCartsSql(input.now, limit)
  const result = await p.atomic([
    sqlStatement(sql`DELETE FROM "cart_lines" WHERE "cart_id" IN (${eligible})`),
    sqlStatement(sql`DELETE FROM "carts" WHERE "id" IN (${eligible})`),
  ])
  return result[1] ?? 0
}
