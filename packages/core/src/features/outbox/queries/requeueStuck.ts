import { outbox } from "@openmers/db"
import { and, eq, lte, sql } from "drizzle-orm"
import type { AtomicStatement, Db, Platform } from "../../../platform"
import { scrubSensitivePayloadSql } from "../sensitivePayload"
import { OUTBOX_LIMITS, type OutboxLimits } from "../types"
import { deadNotificationStatement } from "./markFailed"

export type RequeueStuckInput = {
  now: number
  limits?: Pick<OutboxLimits, "claimTimeoutMs" | "maxAttempts">
}

const STUCK_ERROR = "claim timed out"

function stuck(input: RequeueStuckInput) {
  const timeout = (input.limits ?? OUTBOX_LIMITS).claimTimeoutMs
  return and(eq(outbox.status, "sending"), lte(outbox.claimedAt, input.now - timeout))
}

/**
 * Moves rows stuck in `sending` longer than the timeout back to `failed` (decision 8). A stuck claim
 * counts as an attempt (a message that crashes the worker would loop forever otherwise); on reaching
 * the limit the row becomes `dead` with its secrets scrubbed, like `markFailed`.
 */
export function requeueStuckStatement(db: Db, input: RequeueStuckInput): AtomicStatement {
  const maxAttempts = (input.limits ?? OUTBOX_LIMITS).maxAttempts
  const nextAttempts = sql`${outbox.attempts} + 1`
  const dead = sql`${nextAttempts} >= ${maxAttempts}`
  return db
    .update(outbox)
    .set({
      attempts: nextAttempts,
      status: sql`CASE WHEN ${dead} THEN 'dead' ELSE 'failed' END`,
      payload: sql`CASE WHEN ${dead} THEN ${scrubSensitivePayloadSql(
        outbox.event,
        outbox.payload,
      )} ELSE ${outbox.payload} END`,
      lastError: STUCK_ERROR,
      claimedAt: null,
      updatedAt: input.now,
    })
    .where(stuck(input))
    .toSQL()
}

/** Number of requeued rows (including those that became `dead`). */
export async function requeueStuck(
  p: Pick<Platform, "db" | "atomic">,
  input: RequeueStuckInput,
): Promise<number> {
  const limits = { ...OUTBOX_LIMITS, ...input.limits }
  // Rows about to die get the store-owner notification; its guard re-checks `sending` + last attempt.
  const dying = await p.db
    .select({ id: outbox.id, event: outbox.event, kind: outbox.kind })
    .from(outbox)
    .where(and(stuck(input), eq(outbox.attempts, limits.maxAttempts - 1)))
  const notices = dying.map((row) =>
    deadNotificationStatement({
      id: row.id,
      error: STUCK_ERROR,
      now: input.now,
      topic: row.event ?? row.kind,
      limits,
    }),
  )
  const result = await p.atomic([...notices, requeueStuckStatement(p.db, input)])
  return result[notices.length] ?? 0
}
