import { products, reviews } from "@openmers/db"
import { and, desc, eq, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../platform"

/** Public name left on a review after its author is erased (§6). */
export const ANONYMOUS_REVIEWER = "Anonymous"

/**
 * Customer merge (`11-musteriler` §8): the source's reviews move to the keeper unless the keeper already
 * reviewed that product (one review per customer and product); those duplicates are deleted, the keeper's
 * own review wins.
 */
export function reviewMergeStatements(
  db: Db,
  ids: { keepId: number; mergeId: number },
  ok: SQL,
): AtomicStatement[] {
  const { keepId, mergeId } = ids
  return [
    sqlStatement(sql`UPDATE ${reviews} SET customer_id = ${keepId}
      WHERE customer_id = ${mergeId} AND ${ok}
        AND NOT EXISTS (SELECT 1 FROM ${reviews} k
          WHERE k.customer_id = ${keepId} AND k.product_id = ${reviews}.product_id)`),
    db
      .delete(reviews)
      .where(and(eq(reviews.customerId, mergeId), ok))
      .toSQL(),
  ]
}

/**
 * Erasure (§6): published text stays, the link to the customer is cut and the chosen name is replaced.
 * shortcut: the "also delete my reviews" erasure option is not offered yet; add it with the admin flow.
 */
export function reviewAnonymizeStatement(db: Db, customerId: number): AtomicStatement {
  return db
    .update(reviews)
    .set({ customerId: null, displayName: ANONYMOUS_REVIEWER })
    .where(eq(reviews.customerId, customerId))
    .toSQL()
}

/** The customer's own reviews for the personal data export, newest first; `limit` rows at most. */
export function exportCustomerReviews(db: Db, customerId: number, limit: number) {
  return db
    .select({
      id: reviews.publicId,
      productId: products.publicId,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      displayName: reviews.displayName,
      status: reviews.status,
      verifiedPurchase: reviews.verifiedPurchase,
      locale: reviews.locale,
      createdAt: reviews.createdAt,
      editedAt: reviews.editedAt,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(eq(reviews.customerId, customerId))
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(limit)
}
