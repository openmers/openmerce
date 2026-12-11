import { priceLists } from "@openmers/db"
import { and, eq, isNotNull, lte, sql } from "drizzle-orm"
import type { JobContext } from "../../../jobs/types"
import { type AtomicStatement, affected, sqlStatement } from "../../../platform"
import { reindexForVariantStatement } from "../../catalog/products/reindexForVariant"

/** Lists handled by one tick; the caller passes `nextCursor` back on the next tick. */
export const EXPIRE_PRICE_LISTS_LIMIT = 100

export type ExpirePriceListsInput = {
  /** Maximum lists this tick may expire (default 100). */
  limit?: number
  /** Id of the last list handled by the previous tick (keyset cursor). */
  cursor?: number
}

export type ExpirePriceListsResult = {
  expired: number
  /** Continue from here next tick; `null` when this page was the last one. */
  nextCursor: number | null
}

const activeExpiredGuard = (id: number, now: number) => sql`EXISTS (
  SELECT 1 FROM "price_lists"
  WHERE "id" = ${id} AND "status" = 'active'
    AND "ends_at" IS NOT NULL AND "ends_at" <= ${now})`

/**
 * Deactivates lists whose `ends_at` has passed, one `atomic()` per list. With the channel's default
 * list, a `reindex` job is queued for every priced variant in the same batch, using the same helper
 * and dedupe key as the price write path (`setPrices`); the `pl:<public_id>` tag is purged after the
 * write. Reindex statements run before the update, so their `active` guard is still true on the first
 * run and false on a rerun: a second tick queues nothing and reports `expired: 0`.
 */
export async function expirePriceLists(
  ctx: Pick<JobContext, "platform" | "now">,
  input: ExpirePriceListsInput = {},
): Promise<ExpirePriceListsResult> {
  const limit = input.limit ?? EXPIRE_PRICE_LISTS_LIMIT
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError(`limit must be a positive integer: ${limit}`)
  }
  const cursor = input.cursor ?? 0
  if (!Number.isSafeInteger(cursor) || cursor < 0) {
    throw new RangeError(`cursor must be a non-negative integer: ${cursor}`)
  }
  const { platform: p, now } = ctx
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT "id", "public_id" FROM "price_lists"
      WHERE "status" = 'active' AND "ends_at" IS NOT NULL AND "ends_at" <= ${now}
        AND "id" > ${cursor}
      ORDER BY "id" LIMIT ${limit}`),
  ])

  let expired = 0
  let lastId = cursor
  for (const row of rows) {
    const id = Number(row.id)
    const publicId = String(row.public_id)
    lastId = id
    const [priceRows = []] = await p.batch([
      sqlStatement(sql`SELECT "variant_id" FROM "prices" WHERE "price_list_id" = ${id}`),
    ])
    const [defaultRows = []] = await p.batch([
      sqlStatement(sql`SELECT 1 AS "hit" FROM "channels"
        WHERE "default_price_list_id" = ${id} LIMIT 1`),
    ])
    const guard = activeExpiredGuard(id, now)
    const stmts: AtomicStatement[] = []
    if (defaultRows.length > 0) {
      for (const price of priceRows) {
        stmts.push(reindexForVariantStatement(sql`${Number(price.variant_id)}`, now, guard))
      }
    }
    // The update is last: the guards above must see the list as still active.
    stmts.push(
      p.db
        .update(priceLists)
        .set({ status: "expired", updatedAt: now })
        .where(
          and(
            eq(priceLists.id, id),
            eq(priceLists.status, "active"),
            isNotNull(priceLists.endsAt),
            lte(priceLists.endsAt, now),
          ),
        )
        .toSQL(),
    )
    const result = await p.atomic(stmts)
    if (affected(result, stmts.length - 1)) {
      expired++
      // Same tag literal as the price write path (`setPrices`), which purges `priceListTag`.
      await p.purge([`pl:${publicId}`])
    }
  }

  return {
    expired,
    nextCursor: rows.length === limit ? lastId : null,
  }
}
