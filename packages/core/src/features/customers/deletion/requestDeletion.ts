import { customers } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { CustomerError } from "../types"

/** Waiting period between a deletion request and the retention sweep anonymizing the customer. */
export const DELETION_WAIT_MS = 10 * 86_400_000

export type DeletionRequestInput = {
  customerId: number
  /** Request clock; defaults to `Date.now()`. */
  now?: number
}

type Db = Pick<Platform, "db" | "atomic">

async function deletableRow(platform: Db, customerId: number) {
  const [row] = await platform.db
    .select({
      state: customers.state,
      mergedInto: customers.mergedInto,
      requestedAt: customers.deletionRequestedAt,
    })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1)
  if (!row) throw new CustomerError("NOT_FOUND", "customer not found")
  if (row.state === "anonymized") {
    throw new CustomerError("CUSTOMER_ANONYMIZED", "customer is already anonymized")
  }
  if (row.mergedInto !== null) {
    throw new CustomerError("CUSTOMER_MERGED", "merged customer cannot request deletion")
  }
  return row
}

// Anonymized and merged rows never take a request, even if they changed after the read above.
const open = sql`${customers.state} <> 'anonymized' AND ${customers.mergedInto} IS NULL`

/**
 * Customer-initiated erasure request: only stamps `deletion_requested_at` (the first request wins,
 * repeating it keeps the original date). Nothing is anonymized here; `retentionSweep` does that
 * after `DELETION_WAIT_MS` unless the request was cancelled or a legal hold is set.
 */
export async function requestDeletion(
  platform: Db,
  input: DeletionRequestInput,
): Promise<{ requestedAt: number; changed: boolean }> {
  const row = await deletableRow(platform, input.customerId)
  if (row.requestedAt !== null) return { requestedAt: row.requestedAt, changed: false }
  const now = input.now ?? Date.now()
  await platform.atomic([
    platform.db
      .update(customers)
      .set({ deletionRequestedAt: sql`COALESCE(${customers.deletionRequestedAt}, ${now})` })
      .where(and(eq(customers.id, input.customerId), open))
      .toSQL(),
  ])
  const current = await deletableRow(platform, input.customerId)
  return { requestedAt: current.requestedAt ?? now, changed: current.requestedAt === now }
}

/** Withdraws a pending deletion request; a no-op when none is pending. */
export async function cancelDeletion(
  platform: Db,
  input: DeletionRequestInput,
): Promise<{ changed: boolean }> {
  const row = await deletableRow(platform, input.customerId)
  if (row.requestedAt === null) return { changed: false }
  const [affected] = await platform.atomic([
    platform.db
      .update(customers)
      .set({ deletionRequestedAt: null })
      .where(
        and(
          eq(customers.id, input.customerId),
          open,
          sql`${customers.deletionRequestedAt} IS NOT NULL`,
        ),
      )
      .toSQL(),
  ])
  return { changed: (affected ?? 0) > 0 }
}
