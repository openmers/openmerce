import { auditLog } from "@openmers/db"
import { and, asc, count, desc, gt, gte, isNotNull, lt, lte } from "drizzle-orm"
import type { Db, Storage } from "../../platform"
import { type AnchorKek, type VerifyAnchorsResult, verifyAnchors } from "./anchor"
import type { AuditArchive } from "./archive"
import { archiveMonthKeys, descriptorMatches, findArchiveContent } from "./archiveProof"
import { auditRowHash } from "./chain"

/** `from`/`to` are inclusive `seq` bounds, not timestamps. */
export type VerifyChainInput = {
  from?: number
  to?: number
  /** Vault KEK; anchors are verified only when given (without it the vault is asleep). */
  kek?: AnchorKek
  /** Storage holding the monthly archives; a pruned head is accepted only when one proves it. */
  storage?: Storage
  /** Descriptors from the archive job; when given, the object must match SHA-256 and header too. */
  archives?: readonly AuditArchive[]
}

export type VerifyChainResult = {
  ok: boolean
  /** Sealed rows whose hash was recomputed (an archived head link counts as one). */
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

/** Sealed rows strictly between two seq values; a pruned head must have none in its gap. */
async function sealedBetween(db: Db, after: number, before: number): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(auditLog)
    .where(and(gt(auditLog.seq, after), lt(auditLog.seq, before), isNotNull(auditLog.rowHash)))
  return row?.n ?? 0
}

type HeadProof = {
  /** First row is the archive's last row (the retained head link), so its hash comes from the file. */
  linked: boolean
  expectedPrev: string
  prevSeq: number
}

/**
 * Finds an archive that covers the pruned prefix:
 * - the archive's `tailHash` equals the head's `prev_hash` and its `last_seq` is below the head, or
 * - the head itself is that archive's last row (`tailHash` equals its `row_hash`).
 * A descriptor, when supplied, must still agree on SHA-256, count and seq bounds.
 */
async function proveHead(
  db: Db,
  head: typeof auditLog.$inferSelect,
  input: VerifyChainInput,
): Promise<HeadProof | undefined> {
  if (input.storage === undefined) return undefined
  const keys =
    input.archives && input.archives.length > 0
      ? input.archives.map((archive) => archive.key)
      : archiveMonthKeys(head.createdAt)

  const found = await findArchiveContent(input.storage, keys, (content, key) => {
    if (!descriptorMatches(input.archives, key, content)) return false
    const { header } = content
    if (header.tailHash === head.rowHash && header.lastSeq === head.seq) return true
    return header.tailHash === head.prevHash && header.lastSeq < head.seq
  })
  if (!found) return undefined

  const { header } = found.content
  if (header.lastSeq === head.seq) {
    return { linked: true, expectedPrev: header.tailHash, prevSeq: head.seq }
  }
  // The archive must end immediately before the first remaining sealed row.
  if ((await sealedBetween(db, header.lastSeq, head.seq)) > 0) return undefined
  return {
    linked: false,
    expectedPrev: header.tailHash ?? "",
    prevSeq: header.lastSeq,
  }
}

/**
 * Recomputes the sealed hash chain in `seq` order.
 *
 * Only rows with a `row_hash` are checked: the sealing job writes the chain in `seq` order, so a
 * pending (unsealed) tail is not a break. A gap in the middle means a deleted or unsealed row and is
 * reported at the missing seq. A full scan normally starts at `expectedPrev = null`; after retention
 * deleted the archived prefix, the head is accepted only when a monthly archive proves the link
 * (SHA-256, count and seq bounds, and the archived tail hash equals the head's `prev_hash`). A
 * deleted head with no archive is still reported. With a KEK, `verifyAnchors` closes the tail hole
 * and reads anchors that now point into an archive.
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
  let start = 0

  const head = rows[0]
  if (input.from === undefined && head !== undefined && head.prevHash !== null) {
    const proof = await proveHead(db, head, input)
    if (!proof) return { ok: false, checked: 0, firstBadSeq: head.seq }
    expectedPrev = proof.expectedPrev
    prevSeq = proof.prevSeq
    if (proof.linked) {
      // The head link is covered by the archive; its own hash chain was recomputed there.
      if ((await auditRowHash(head.prevHash, head)) !== head.rowHash) {
        return { ok: false, checked: 0, firstBadSeq: head.seq }
      }
      checked += 1
      expectedPrev = head.rowHash
      start = 1
    }
  }

  for (const row of rows.slice(start)) {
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

  const anchors = await verifyAnchors(db, {
    kek: input.kek,
    from: input.from,
    to: input.to,
    storage: input.storage,
    archives: input.archives,
  })
  return { ok: anchors.ok, checked, anchors }
}
