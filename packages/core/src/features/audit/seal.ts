import { auditLog } from "@openmers/db"
import { and, asc, desc, eq, isNotNull, isNull, lt } from "drizzle-orm"
import type { AtomicStatement, Db, Platform } from "../../platform"
import { auditRowHash } from "./chain"

/**
 * Sealing job limits. A tick seals at most `batchSize * maxBatches` rows, so one slow tick does not
 * hold the maintenance loop forever; the rest is picked up by the next tick.
 */
export const SEAL_LIMITS = { batchSize: 100, maxBatches: 10 } as const

export type SealAuditLogInput = {
  batchSize?: number
  maxBatches?: number
}

export type SealAuditLogResult = {
  /** Rows this run actually sealed (conditional updates that won). */
  sealed: number
  /** Batches attempted; a run that found nothing does 0. */
  batches: number
  /** `true` when the last read came back empty: no unsealed row is left. */
  caughtUp: boolean
}

/** Hash of the row just before `seq`, or `null` when the chain starts there. */
async function previousSealedHash(db: Db, seq: number): Promise<string | null> {
  const [row] = await db
    .select({ rowHash: auditLog.rowHash })
    .from(auditLog)
    .where(and(lt(auditLog.seq, seq), isNotNull(auditLog.rowHash)))
    .orderBy(desc(auditLog.seq))
    .limit(1)
  return row?.rowHash ?? null
}

function guardedUpdate(
  db: Db,
  row: { seq: number },
  prevHash: string | null,
  rowHash: string,
): AtomicStatement {
  // `row_hash IS NULL` is the lock: whoever seals the row first wins, the other writer changes 0 rows
  // and therefore cannot overwrite an existing hash or fork the chain.
  return db
    .update(auditLog)
    .set({ prevHash, rowHash })
    .where(and(eq(auditLog.seq, row.seq), isNull(auditLog.rowHash)))
    .toSQL()
}

/**
 * Seals unsealed rows (`row_hash IS NULL`) in `seq` order, in batches, with
 * `SHA-256(prev_hash ‖ canonical(row))` from `chain.ts`.
 *
 * Designed for a single consumer but safe against a second one:
 * - the hashes are deterministic and rows are read in `seq` order, so both runners compute the same chain;
 * - each row is written with a conditional `UPDATE ... WHERE row_hash IS NULL` in one `atomic()` per
 *   batch, so a lost race writes nothing (no double seal, no fork) and the next tick continues.
 *
 * Idempotent and crash-resumed: a batch either commits whole or not at all, and the next call starts
 * again from the first row that is still unsealed.
 */
export async function sealAuditLog(
  p: Pick<Platform, "db" | "atomic">,
  input: SealAuditLogInput = {},
): Promise<SealAuditLogResult> {
  const batchSize = input.batchSize ?? SEAL_LIMITS.batchSize
  const maxBatches = input.maxBatches ?? SEAL_LIMITS.maxBatches
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError(`batchSize must be a positive integer: ${batchSize}`)
  }
  if (!Number.isInteger(maxBatches) || maxBatches < 1) {
    throw new RangeError(`maxBatches must be a positive integer: ${maxBatches}`)
  }

  let sealed = 0
  let batches = 0
  let caughtUp = false

  for (let i = 0; i < maxBatches; i += 1) {
    const rows = await p.db
      .select()
      .from(auditLog)
      .where(isNull(auditLog.rowHash))
      .orderBy(asc(auditLog.seq))
      .limit(batchSize)
    if (rows.length === 0) {
      caughtUp = true
      break
    }

    let prevHash = await previousSealedHash(p.db, rows[0]?.seq ?? 0)
    const statements: AtomicStatement[] = []
    for (const row of rows) {
      const rowHash = await auditRowHash(prevHash, row)
      statements.push(guardedUpdate(p.db, row, prevHash, rowHash))
      prevHash = rowHash
    }

    const result = await p.atomic(statements)
    const changed = result.reduce((sum, n) => sum + n, 0)
    sealed += changed
    batches += 1

    // A row disappeared or another runner sealed part of the batch; stop and let the next tick
    // recompute from what is actually unsealed.
    if (changed < rows.length) break
    if (rows.length < batchSize) {
      caughtUp = true
      break
    }
  }

  return { sealed, batches, caughtUp }
}
