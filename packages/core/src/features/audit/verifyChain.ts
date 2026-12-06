import { auditLog } from "@openmers/db"
import { and, asc, desc, gte, isNotNull, lt, lte } from "drizzle-orm"
import type { Db } from "../../platform"
import { type AnchorKek, type VerifyAnchorsResult, verifyAnchors } from "./anchor"
import { auditRowHash } from "./chain"

/** `from`/`to` are inclusive `seq` bounds, not timestamps. */
export type VerifyChainInput = {
  from?: number
  to?: number
  /** Vault KEK; anchors are verified only when given (without it the vault is asleep). */
  kek?: AnchorKek
}

export type VerifyChainResult = {
  ok: boolean
  /** Sealed rows whose hash was recomputed. */
  checked: number
  /** Seq of the first break: missing, reordered or tampered row. */
  firstBadSeq?: number
  /** Present only when a KEK was given; anchors are checked in the same seq range. */
  anchors?: VerifyAnchorsResult
}

async function latestSealedBefore(
  db: Db,
  seq: number,
): Promise<{ seq: number; rowHash: string | null } | undefined> {
  const [row] = await db
    .select({ seq: auditLog.seq, rowHash: auditLog.rowHash })
    .from(auditLog)
    .where(and(lt(auditLog.seq, seq), isNotNull(auditLog.rowHash)))
    .orderBy(desc(auditLog.seq))
    .limit(1)
  return row
}

/**
 * Recomputes the sealed hash chain in `seq` order.
 *
 * Only rows with a `row_hash` are checked: the sealing job writes the chain in `seq` order, so a
 * pending (unsealed) tail is not a break. A gap in the middle means a deleted or unsealed row and is
 * reported at the missing seq. Deleting the last sealed rows is invisible here; with a KEK,
 * `verifyAnchors` closes that hole through the signed daily anchors. A `from` bound also pins the
 * row below it, so a deleted head is detected at `from`.
 */
export async function verifyChain(
  db: Db,
  input: VerifyChainInput = {},
): Promise<VerifyChainResult> {
  const filters = [isNotNull(auditLog.rowHash)]
  if (input.from !== undefined) filters.push(gte(auditLog.seq, input.from))
  if (input.to !== undefined) filters.push(lte(auditLog.seq, input.to))

  const rows = await db
    .select()
    .from(auditLog)
    .where(and(...filters))
    .orderBy(asc(auditLog.seq))

  const before = input.from === undefined ? undefined : await latestSealedBefore(db, input.from)
  let expectedPrev = before?.rowHash ?? null
  // With an explicit `from`, seq `from - 1` is the first position that must follow `before`.
  let prevSeq = input.from === undefined ? null : (before?.seq ?? input.from - 1)

  let checked = 0
  for (const row of rows) {
    if (prevSeq !== null && row.seq !== prevSeq + 1) {
      return { ok: false, checked, firstBadSeq: prevSeq + 1 }
    }
    if (row.prevHash !== expectedPrev) {
      return { ok: false, checked, firstBadSeq: row.seq }
    }
    if ((await auditRowHash(expectedPrev, row)) !== row.rowHash) {
      return { ok: false, checked, firstBadSeq: row.seq }
    }
    checked += 1
    expectedPrev = row.rowHash
    prevSeq = row.seq
  }

  if (input.kek === undefined || input.kek === "") return { ok: true, checked }

  const anchors = await verifyAnchors(db, { kek: input.kek, from: input.from, to: input.to })
  return { ok: anchors.ok, checked, anchors }
}
