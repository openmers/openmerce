import type { AtomicResult, AtomicStatement, BatchRows } from "@openmers/core"
import type { D1Session } from "./bindings"

// Measured on a real D1 database (2026-12-06): a batch of 5000 statements ran and rolled back as one
// unit, so this cap follows that measurement. The D1 limit that does bite is 100 bound parameters per
// statement (`platform/chunk.ts`), not the number of statements.
// shortcut: raise it only after measuring latency and the plan's limits for larger batches.
export const D1_BATCH_LIMIT = 5000

function assertWithinLimit(count: number): void {
  if (count > D1_BATCH_LIMIT) {
    throw new RangeError(
      `D1 batch accepts at most ${D1_BATCH_LIMIT} statements, got ${count}; split the statements across batches`,
    )
  }
}

/** Binds every statement and sends them in a single `batch()` call, preserving order. */
function preparedBatch(session: D1Session, stmts: readonly AtomicStatement[]) {
  assertWithinLimit(stmts.length)
  return stmts.map((s) => session.prepare(s.sql).bind(...s.params))
}

function assertSucceeded(results: readonly { success?: boolean }[]): void {
  const failed = results.findIndex((r) => r.success === false)
  if (failed !== -1) throw new Error(`D1 batch statement ${failed} failed`)
}

/**
 * All-or-nothing writes (`01-platform-arayuzu` §1): one `batch()` call, D1 applies it as an implicit
 * transaction, and the returned `meta.changes` values are reported in statement order. If D1 rejects
 * the batch (or reports a failed statement) the error is propagated, never swallowed.
 */
export function d1Atomic(session: D1Session) {
  return async (stmts: readonly AtomicStatement[]): Promise<AtomicResult> => {
    if (stmts.length === 0) return []
    const results = await session.batch(preparedBatch(session, stmts))
    assertSucceeded(results)
    return results.map((r) => Number(r.meta?.changes ?? 0))
  }
}

/**
 * Independent reads in one round trip; rows come back per statement, in query order. A `batch()` is
 * atomic in D1, which is harmless for reads and keeps the same statement cap as `atomic()`.
 */
export function d1Batch(session: D1Session) {
  return async (queries: readonly AtomicStatement[]): Promise<BatchRows[]> => {
    if (queries.length === 0) return []
    const results = await session.batch(preparedBatch(session, queries))
    assertSucceeded(results)
    return results.map((r) => (r.results ?? []) as BatchRows)
  }
}
