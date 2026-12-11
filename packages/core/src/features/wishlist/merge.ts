import { wishlistItems } from "@openmers/db"
import { and, eq, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../platform"
import { WISHLIST_LIMIT } from "./items"

export type WishlistMergeIds = { keepId: number; mergeId: number }

/**
 * Moves a merged customer's favourites to the keeper (`11-musteriler` §8, SIRA 210). The keeper's own
 * rows always win the unique `(channel, customer, product, coalesce(variant, 0))` index, and only as many
 * source rows as fit under the 200-per-customer-and-channel cap are moved, oldest first. The remaining
 * source rows are deleted with the customer's list.
 */
export function wishlistMergeStatements(db: Db, ids: WishlistMergeIds, ok: SQL): AtomicStatement[] {
  const { keepId, mergeId } = ids
  return [
    sqlStatement(sql`INSERT OR IGNORE INTO ${wishlistItems}
      (channel_id, customer_id, product_id, variant_id, created_at)
      SELECT w.channel_id, ${keepId}, w.product_id, w.variant_id, w.created_at
      FROM ${wishlistItems} w
      WHERE w.customer_id = ${mergeId} AND ${ok}
        AND NOT EXISTS (SELECT 1 FROM ${wishlistItems} k
          WHERE k.customer_id = ${keepId}
            AND k.channel_id = w.channel_id
            AND k.product_id = w.product_id
            AND coalesce(k.variant_id, 0) = coalesce(w.variant_id, 0))
        AND (SELECT count(*) FROM ${wishlistItems} r
          WHERE r.customer_id = ${mergeId}
            AND r.channel_id = w.channel_id
            AND (r.created_at < w.created_at OR (r.created_at = w.created_at AND r.id <= w.id))
            AND NOT EXISTS (SELECT 1 FROM ${wishlistItems} k2
              WHERE k2.customer_id = ${keepId}
                AND k2.channel_id = r.channel_id
                AND k2.product_id = r.product_id
                AND coalesce(k2.variant_id, 0) = coalesce(r.variant_id, 0)))
          <= ${WISHLIST_LIMIT} - (SELECT count(*) FROM ${wishlistItems} kc
            WHERE kc.customer_id = ${keepId} AND kc.channel_id = w.channel_id)`),
    db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.customerId, mergeId), ok))
      .toSQL(),
  ]
}
