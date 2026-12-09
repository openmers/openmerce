import { outbox } from "@openmers/db"
import { inArray, sql } from "drizzle-orm"
import type { Db, Platform } from "../../../platform"
import { OUTBOX_LIST_STATUSES, type OutboxListStatus } from "./list"

export type OutboxStatusCounts = Record<OutboxListStatus, number>

/**
 * `count(*)` per list status; the `(status, created_at)` index leads with `status`, so the group uses it
 * instead of scanning. The outbox is one system queue (no channel column), so counts are queue-wide and
 * stay the same whichever channel reads them.
 */
export function countByStatusQuery(
  db: Db,
  statuses: readonly OutboxListStatus[] = OUTBOX_LIST_STATUSES,
) {
  return db
    .select({ status: outbox.status, count: sql<number>`count(*)` })
    .from(outbox)
    .where(inArray(outbox.status, [...statuses]))
    .groupBy(outbox.status)
}

/** Pending, failed and dead job counts for the shared outbox queue. */
export async function countByStatus(
  p: Pick<Platform, "db">,
  statuses: readonly OutboxListStatus[] = OUTBOX_LIST_STATUSES,
): Promise<OutboxStatusCounts> {
  const counts: OutboxStatusCounts = { pending: 0, failed: 0, dead: 0 }
  const rows = await countByStatusQuery(p.db, statuses)
  for (const row of rows) {
    if (row.status === "pending" || row.status === "failed" || row.status === "dead") {
      counts[row.status] = Number(row.count)
    }
  }
  return counts
}
