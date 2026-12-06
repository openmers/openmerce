import { auditLog } from "@openmers/db"
import { and, count, gte, isNotNull, lte, max, notInArray } from "drizzle-orm"
import type { Platform } from "../../platform"
import { type AuditArchive, type ReadArchive, readArchiveObject } from "./archive"

export type RetentionSkipReason =
  | "object-missing"
  | "object-unreadable"
  | "sha-mismatch"
  | "header-mismatch"
  | "rows-mismatch"
  | "nothing-to-delete"

export type RetainAuditInput = {
  /** Archives returned by `archiveExpiredAudit` in the same run (or re-read on a retry). */
  archives: readonly AuditArchive[]
}

export type RetainAuditResult = {
  /** Rows matched by the delete predicates (the boundary rows below are excluded). */
  deleted: number
  /** Months whose rows were pruned after their archive verified. */
  months: string[]
  skipped: { month: string; reason: RetentionSkipReason }[]
}

/**
 * Deletes archived rows, after re-reading each archive object and matching its SHA-256, count and
 * `seq` bounds against the descriptor. Any mismatch — missing/unreadable object, different bytes,
 * different header, more rows in range than the file covers — leaves the rows in place; a failed
 * archive therefore deletes nothing. Fewer rows in range means an earlier run already pruned some:
 * the remaining ones are finished off, so repeated runs converge instead of leaving one stale
 * boundary row per run. Rows without a `row_hash` (unsealed) never match the predicate.
 *
 * Two sealed rows always survive:
 * - the newest sealed row (`max(seq)`), so the unsealed tail keeps a `prev_hash` target and the
 *   latest anchor still finds its `last_hash`;
 * - the newest archived row (`max(archive.lastSeq)`), the pruned head link.
 *
 * `verifyChain` starts a full scan from `expectedPrev = null`; the row after a pruned prefix points
 * at a deleted `prev_hash`, so a scan without `from` reports a break at that seq. Verify a pruned
 * chain with `from = max(archive.lastSeq) + 1`: `latestSealedBefore` then finds the retained head
 * link and the rest of the chain verifies. Anchors whose `last_seq` falls in the pruned range are
 * outside that `from` range and are not checked; this module never deletes `audit_anchors`, and the
 * archive file carries them, so re-pointing anchors at archives stays a separate job.
 */
export async function retainExpiredAudit(
  p: Pick<Platform, "db" | "storage">,
  input: RetainAuditInput,
): Promise<RetainAuditResult> {
  const result: RetainAuditResult = { deleted: 0, months: [], skipped: [] }
  if (input.archives.length === 0) return result

  const [bounds] = await p.db
    .select({ tail: max(auditLog.seq) })
    .from(auditLog)
    .where(isNotNull(auditLog.rowHash))
  const archivedHead = Math.max(...input.archives.map((archive) => archive.lastSeq))
  const boundary = [...new Set([bounds?.tail ?? null, archivedHead])]

  for (const archive of input.archives) {
    const skip = (reason: RetentionSkipReason): void => {
      result.skipped.push({ month: archive.month, reason })
    }

    let object: ReadArchive | null = null
    try {
      object = await readArchiveObject(p.storage, archive.key)
    } catch {
      // Corrupt or truncated object: not proof of a complete archive, so nothing is deleted.
      skip("object-unreadable")
      continue
    }
    if (!object) {
      skip("object-missing")
      continue
    }
    if (object.sha256 !== archive.sha256) {
      skip("sha-mismatch")
      continue
    }
    const { header } = object
    if (
      header.month !== archive.month ||
      header.count !== archive.count ||
      header.firstSeq !== archive.firstSeq ||
      header.lastSeq !== archive.lastSeq
    ) {
      skip("header-mismatch")
      continue
    }

    const range = and(
      isNotNull(auditLog.rowHash),
      gte(auditLog.seq, archive.firstSeq),
      lte(auditLog.seq, archive.lastSeq),
    )
    const [rowCount] = await p.db.select({ n: count() }).from(auditLog).where(range)
    const actual = rowCount?.n ?? 0
    // More rows than the file covers is an anomaly; fewer means an earlier run already pruned some.
    if (actual > archive.count) {
      skip("rows-mismatch")
      continue
    }

    const keep = boundary.filter(
      (seq): seq is number => seq !== null && seq >= archive.firstSeq && seq <= archive.lastSeq,
    )
    const deletable = actual - keep.length
    if (deletable <= 0) {
      skip("nothing-to-delete")
      continue
    }

    await p.db
      .delete(auditLog)
      .where(keep.length === 0 ? range : and(range, notInArray(auditLog.seq, keep)))
    result.deleted += deletable
    result.months.push(archive.month)
  }

  return result
}
