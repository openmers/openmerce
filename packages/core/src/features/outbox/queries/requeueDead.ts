import { outbox } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { AtomicStatement, Db, Platform } from "../../../platform"

/**
 * A `dead` row back to `pending`, attempts reset to 0 (`admin.outbox.requeue`). Conditional on `dead`,
 * so a second click does not rewind a row already sent.
 */
export function requeueDeadStatement(db: Db, publicId: string, now: number): AtomicStatement {
  return db
    .update(outbox)
    .set({
      status: "pending",
      attempts: 0,
      lastError: null,
      claimedAt: null,
      nextAttemptAt: now,
      updatedAt: now,
    })
    .where(and(eq(outbox.publicId, publicId), eq(outbox.status, "dead")))
    .toSQL()
}

/**
 * `true` = the row moved to `pending` in this call. `before` statements (e.g. a guarded audit row)
 * run first in the same transaction.
 */
export async function requeueDead(
  p: Pick<Platform, "db" | "atomic">,
  publicId: string,
  now: number,
  before: readonly AtomicStatement[] = [],
): Promise<boolean> {
  const result = await p.atomic([...before, requeueDeadStatement(p.db, publicId, now)])
  return (result[before.length] ?? 0) > 0
}
