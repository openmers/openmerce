import {
  productChannels,
  products,
  productVariants,
  backInStockSubscriptions as subs,
  variantChannels,
} from "@openmers/db"
import { and, asc, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, type Platform, sqlStatement } from "../../platform"
import { enqueueStatement } from "../outbox"
import { orderableSql } from "./sellable"
import { getBackInStockSettings } from "./settings"

/** At most this many subscriptions per run; keeps the atomic batch small. */
export const BACK_IN_STOCK_NOTIFY_LIMIT = 100
export const BACK_IN_STOCK_EVENT = "back_in_stock.available"

/** Event first (guard sees the pre-state), then the mark; both in one `atomic()`. */
function notifyStatements(p: Pick<Platform, "db">, id: number, now: number): AtomicStatement[] {
  return [
    enqueueStatement(
      p.db,
      {
        kind: "event",
        event: BACK_IN_STOCK_EVENT,
        payload: { subscription: id },
        dedupeKey: `back_in_stock:${id}`,
      },
      now,
      sql`EXISTS (SELECT 1 FROM ${subs} WHERE ${subs.id} = ${id} AND ${subs.notifiedAt} IS NULL)`,
    ),
    sqlStatement(
      sql`UPDATE ${subs} SET notified_at = ${now} WHERE ${subs.id} = ${id} AND ${subs.notifiedAt} IS NULL`,
    ),
  ]
}

/**
 * Enqueues one `back_in_stock.available` event per waiting subscription whose variant is live in its
 * channel and can be ordered again, marking `notified_at` in the same atomic batch so a subscription is
 * never notified twice (a later re-subscribe re-arms it). Marketing consent is not required: the
 * subscription itself is the shopper's explicit request for this one mail, which still carries the
 * unsubscribe footer. Does nothing while the app is disabled. Returns the number of rows marked.
 */
export async function notifyBackInStock(
  p: Pick<Platform, "db" | "atomic">,
  input: { now: number; limit?: number },
): Promise<number> {
  if (!(await getBackInStockSettings(p.db)).enabled) return 0
  const rows = await p.db
    .select({ id: subs.id })
    .from(subs)
    .innerJoin(productVariants, eq(productVariants.id, subs.variantId))
    .innerJoin(
      variantChannels,
      and(
        eq(variantChannels.variantId, productVariants.id),
        eq(variantChannels.channelId, subs.channelId),
      ),
    )
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(
      productChannels,
      and(
        eq(productChannels.productId, products.id),
        eq(productChannels.channelId, subs.channelId),
      ),
    )
    .where(
      and(
        isNull(subs.notifiedAt),
        isNull(productVariants.deletedAt),
        eq(products.status, "active"),
        isNull(products.deletedAt),
        orderableSql(subs.channelId),
      ),
    )
    .orderBy(asc(subs.id))
    .limit(input.limit ?? BACK_IN_STOCK_NOTIFY_LIMIT)
  if (rows.length === 0) return 0
  const result = await p.atomic(rows.flatMap((r) => notifyStatements(p, r.id, input.now)))
  let marked = 0
  for (let i = 1; i < result.length; i += 2) marked += result[i] ?? 0
  return marked
}
