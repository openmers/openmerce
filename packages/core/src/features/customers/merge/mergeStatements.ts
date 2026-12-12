import {
  addresses,
  carts,
  consents,
  customerChannels,
  customerConsentState,
  customerGroupMembers,
  customerNotes,
  customers,
  customerTags,
  digitalEntitlements,
  orders,
  promotionUsage,
  sessions,
  users,
} from "@openmers/db"
import { and, eq, inArray, type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../../platform"
import { backInStockMergeStatements } from "../../backInStock"
import { reviewMergeStatements } from "../../reviews"
import { wishlistMergeStatements } from "../../wishlist"
import { ADDRESS_LIMIT } from "../addresses/statements"

export type MergeIds = { keepId: number; mergeId: number; mergeVersion: number }

/**
 * Write-time guard repeated on every statement: both rows still unmerged and not anonymized, the source row
 * unchanged since the preview (version lock) and the combined address count within the limit. The batch runs
 * in one transaction, so it either holds for every statement or for none.
 */
export function mergeGuard(ids: MergeIds): SQL {
  return sql`(SELECT count(*) FROM ${customers}
      WHERE ${customers.id} IN (${ids.keepId}, ${ids.mergeId})
        AND ${customers.mergedInto} IS NULL AND ${customers.state} <> 'anonymized') = 2
    AND (SELECT ${customers.version} FROM ${customers} WHERE ${customers.id} = ${ids.mergeId}) = ${ids.mergeVersion}
    AND (SELECT count(*) FROM ${addresses}
      WHERE ${addresses.customerId} IN (${ids.keepId}, ${ids.mergeId})) <= ${ADDRESS_LIMIT}`
}

/** Plain re-points: every row keeps its id and content, only the owner changes. */
export function repointStatements(db: Db, ids: MergeIds, ok: SQL): AtomicStatement[] {
  const { keepId, mergeId } = ids
  return [
    db
      .update(orders)
      .set({ customerId: keepId })
      .where(and(eq(orders.customerId, mergeId), ok))
      .toSQL(),
    db
      .update(orders)
      .set({ placedByCustomerId: keepId })
      .where(and(eq(orders.placedByCustomerId, mergeId), ok))
      .toSQL(),
    db
      .update(carts)
      .set({ customerId: keepId })
      .where(and(eq(carts.customerId, mergeId), ok))
      .toSQL(),
    db
      .update(addresses)
      .set({ customerId: keepId })
      .where(and(eq(addresses.customerId, mergeId), ok))
      .toSQL(),
    db
      .update(customerNotes)
      .set({ customerId: keepId })
      .where(and(eq(customerNotes.customerId, mergeId), ok))
      .toSQL(),
    db
      .update(consents)
      .set({ customerId: keepId })
      .where(and(eq(consents.customerId, mergeId), ok))
      .toSQL(),
    db
      .update(digitalEntitlements)
      .set({ customerId: keepId })
      .where(and(eq(digitalEntitlements.customerId, mergeId), ok))
      .toSQL(),
    // Per-customer promotion limits follow the person, not the duplicate row.
    db
      .update(promotionUsage)
      .set({ customerId: keepId })
      .where(and(eq(promotionUsage.customerId, mergeId), ok))
      .toSQL(),
  ]
}

/**
 * Keyed link rows: copied with `INSERT OR IGNORE` (the keeper's row wins on a duplicate key), then the source
 * rows are dropped. Channel links stay on the source too, so the merged row remains visible (and a rerun
 * reads `CUSTOMER_MERGED`, not `NOT_FOUND`).
 */
export function dedupeStatements(db: Db, ids: MergeIds, ok: SQL): AtomicStatement[] {
  const { keepId, mergeId } = ids
  return [
    sqlStatement(sql`INSERT OR IGNORE INTO ${customerChannels}
      (customer_id, channel_id, created_at)
      SELECT ${keepId}, ${customerChannels.channelId}, ${customerChannels.createdAt}
      FROM ${customerChannels} WHERE ${customerChannels.customerId} = ${mergeId} AND ${ok}`),
    sqlStatement(sql`INSERT OR IGNORE INTO ${customerTags} (customer_id, tag)
      SELECT ${keepId}, ${customerTags.tag}
      FROM ${customerTags} WHERE ${customerTags.customerId} = ${mergeId} AND ${ok}`),
    db
      .delete(customerTags)
      .where(and(eq(customerTags.customerId, mergeId), ok))
      .toSQL(),
    sqlStatement(sql`INSERT OR IGNORE INTO ${customerGroupMembers}
      (group_id, customer_id, source, added_at)
      SELECT ${customerGroupMembers.groupId}, ${keepId}, ${customerGroupMembers.source},
        ${customerGroupMembers.addedAt}
      FROM ${customerGroupMembers} WHERE ${customerGroupMembers.customerId} = ${mergeId} AND ${ok}`),
    db
      .delete(customerGroupMembers)
      .where(and(eq(customerGroupMembers.customerId, mergeId), ok))
      .toSQL(),
    sqlStatement(sql`INSERT OR IGNORE INTO ${customerConsentState}
      (customer_id, channel, purpose, status, updated_at)
      SELECT ${keepId}, ${customerConsentState.channel}, ${customerConsentState.purpose},
        ${customerConsentState.status}, ${customerConsentState.updatedAt}
      FROM ${customerConsentState} WHERE ${customerConsentState.customerId} = ${mergeId} AND ${ok}`),
    db
      .delete(customerConsentState)
      .where(and(eq(customerConsentState.customerId, mergeId), ok))
      .toSQL(),
    ...wishlistMergeStatements(db, ids, ok),
    ...reviewMergeStatements(db, ids, ok),
    ...backInStockMergeStatements(db, ids, ok),
  ]
}

/**
 * Sign-in and profile: the keeper inherits the source's default addresses only where it has none; the
 * source's sessions are deleted and both accounts' `session_version` bumps (source: invalidation, keeper:
 * its commerce group set may have changed). The source row is marked last; `disabled` makes
 * `loadCustomerActor` reject any future session bound to it.
 */
export function profileStatements(
  db: Db,
  ids: MergeIds,
  ok: SQL,
  now: number,
): { stmts: AtomicStatement[]; markIndex: number } {
  const { keepId, mergeId } = ids
  const sourceDefault = (column: SQL) =>
    sql`(SELECT ${column} FROM ${customers} WHERE ${customers.id} = ${mergeId})`
  const stmts = [
    db
      .update(customers)
      .set({
        defaultShippingAddressId: sql`COALESCE(${customers.defaultShippingAddressId}, ${sourceDefault(
          sql`${customers.defaultShippingAddressId}`,
        )})`,
        defaultBillingAddressId: sql`COALESCE(${customers.defaultBillingAddressId}, ${sourceDefault(
          sql`${customers.defaultBillingAddressId}`,
        )})`,
        version: sql`${customers.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(customers.id, keepId), ok))
      .toSQL(),
    db
      .delete(sessions)
      .where(and(eq(sessions.customerId, mergeId), ok))
      .toSQL(),
    db
      .update(users)
      .set({ sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date(now) })
      .where(
        and(
          inArray(
            users.id,
            db
              .select({ id: customers.userId })
              .from(customers)
              .where(inArray(customers.id, [keepId, mergeId])),
          ),
          ok,
        ),
      )
      .toSQL(),
    db
      .update(customers)
      .set({
        mergedInto: keepId,
        state: "disabled",
        defaultShippingAddressId: null,
        defaultBillingAddressId: null,
        version: sql`${customers.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(customers.id, mergeId), ok))
      .toSQL(),
  ]
  return { stmts, markIndex: stmts.length - 1 }
}
