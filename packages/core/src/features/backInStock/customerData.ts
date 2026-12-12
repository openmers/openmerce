import { productVariants, backInStockSubscriptions as subs } from "@openmers/db"
import { and, desc, eq, or, type SQL, sql } from "drizzle-orm"
import type { AtomicStatement, Db, Platform } from "../../platform"
import { normalizeBackInStockEmail } from "./subscribe"

/**
 * Customer merge (`11-musteriler` §8): rows are unique per channel, variant and e-mail, never per customer,
 * so the source's subscriptions simply move to the keeper.
 */
export function backInStockMergeStatements(
  db: Db,
  ids: { keepId: number; mergeId: number },
  ok: SQL,
): AtomicStatement[] {
  return [
    db
      .update(subs)
      .set({ customerId: ids.keepId })
      .where(and(eq(subs.customerId, ids.mergeId), ok))
      .toSQL(),
  ]
}

/** Erasure: every subscription of the customer or of their address (also guest ones) is deleted. */
export function backInStockErasureStatement(
  db: Db,
  customerId: number,
  email: string | null,
): AtomicStatement {
  const byEmail = email ? eq(subs.email, normalizeBackInStockEmail(email)) : sql`0`
  return db
    .delete(subs)
    .where(or(eq(subs.customerId, customerId), byEmail))
    .toSQL()
}

/** Marketing unsubscribe: every subscription of the address in the channel goes, guest or not. */
export async function deleteBackInStockByEmail(
  platform: Pick<Platform, "db">,
  channelId: number,
  email: string,
): Promise<void> {
  await platform.db
    .delete(subs)
    .where(and(eq(subs.channelId, channelId), eq(subs.email, normalizeBackInStockEmail(email))))
}

/** The customer's linked subscriptions in one channel for the personal data export, newest first. */
export function exportCustomerBackInStock(
  db: Db,
  customerId: number,
  channelId: number,
  limit: number,
) {
  return db
    .select({
      variantId: productVariants.publicId,
      email: subs.email,
      locale: subs.locale,
      createdAt: subs.createdAt,
      notifiedAt: subs.notifiedAt,
    })
    .from(subs)
    .innerJoin(productVariants, eq(productVariants.id, subs.variantId))
    .where(and(eq(subs.customerId, customerId), eq(subs.channelId, channelId)))
    .orderBy(desc(subs.createdAt), desc(subs.id))
    .limit(limit)
}
