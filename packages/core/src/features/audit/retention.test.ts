import { auditLog } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { asc, eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { archiveExpiredAudit, readArchiveObject } from "./archive"
import { auditStatement } from "./auditStatement"
import { auditRowHash } from "./chain"
import { retainExpiredAudit } from "./retention"
import { verifyChain } from "./verifyChain"

const DAY_MS = 86_400_000
const NOW = Date.UTC(2026, 11, 6, 12)
const JAN = Date.UTC(2023, 0, 15, 12)
const FEB = Date.UTC(2023, 1, 10, 12)
const RECENT = Date.UTC(2026, 11, 1, 12)

type Platform = ReturnType<typeof sqlitePlatform>

async function addRow(p: Platform, name: string, createdAt: number): Promise<void> {
  await p.atomic([
    auditStatement(
      p.db,
      { publicId: `aud_${name}`, actor: { type: "admin", id: 1 }, action: `test:${name}` },
      createdAt,
    ),
  ])
}

async function seal(p: Platform): Promise<void> {
  const rows = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))
  let prev: string | null = null
  for (const row of rows) {
    const hash = await auditRowHash(prev, row)
    await p.db
      .update(auditLog)
      .set({ prevHash: prev, rowHash: hash })
      .where(eq(auditLog.seq, row.seq))
    prev = hash
  }
}

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Replaces an archive object with a valid gzip of the given header and returns its SHA-256. */
async function replaceArchive(
  p: Platform,
  key: string,
  header: Record<string, unknown>,
  extra = "",
): Promise<string> {
  await p.storage.put(key, await gzip(`${JSON.stringify(header)}${extra}`), {
    contentType: "application/gzip",
  })
  const read = await readArchiveObject(p.storage, key)
  if (!read) throw new Error("archive not readable after replace")
  return read.sha256
}

async function seqs(p: Platform): Promise<number[]> {
  const rows = await p.db.select({ seq: auditLog.seq }).from(auditLog).orderBy(asc(auditLog.seq))
  return rows.map((row) => row.seq)
}

describeOnTargets("audit retention", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("deletes nothing when the archive write failed silently", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await addRow(p, "b", JAN + DAY_MS)
    await seal(p)
    p.storage.put = async () => undefined

    const archives = await archiveExpiredAudit(p, { now: NOW })
    const result = await retainExpiredAudit(p, { archives })
    expect(result).toEqual({
      deleted: 0,
      months: [],
      skipped: [{ month: "2023-01", reason: "object-missing" }],
    })
    expect(await seqs(p)).toEqual([1, 2])
  })

  it("deletes nothing when the stored object no longer matches the archive sha256", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await addRow(p, "b", JAN + DAY_MS)
    await seal(p)
    const [archive] = await archiveExpiredAudit(p, { now: NOW })
    if (!archive) throw new Error("no archive")
    await replaceArchive(
      p,
      archive.key,
      {
        version: 1,
        month: "2023-01",
        firstSeq: 1,
        lastSeq: 2,
        count: 2,
        headPrevHash: null,
        tailHash: "x",
      },
      '\n{"kind":"anchor"}',
    )

    const result = await retainExpiredAudit(p, { archives: [archive] })
    expect(result).toMatchObject({
      deleted: 0,
      skipped: [{ month: "2023-01", reason: "sha-mismatch" }],
    })
    expect(await seqs(p)).toEqual([1, 2])
  })

  it("deletes nothing when the object header disagrees with the archive descriptor", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await addRow(p, "b", JAN + DAY_MS)
    await seal(p)
    const [archive] = await archiveExpiredAudit(p, { now: NOW })
    if (!archive) throw new Error("no archive")
    const sha256 = await replaceArchive(p, archive.key, {
      version: 1,
      month: "2023-01",
      firstSeq: 1,
      lastSeq: 2,
      count: 5,
      headPrevHash: null,
      tailHash: "x",
    })

    const result = await retainExpiredAudit(p, { archives: [{ ...archive, sha256 }] })
    expect(result).toMatchObject({
      deleted: 0,
      skipped: [{ month: "2023-01", reason: "header-mismatch" }],
    })
    expect(await seqs(p)).toEqual([1, 2])
  })

  it("keeps unsealed rows", async () => {
    const p = platform()
    await addRow(p, "unsealed", JAN)
    await addRow(p, "a", JAN + DAY_MS)
    await addRow(p, "b", JAN + 2 * DAY_MS)
    await addRow(p, "c", JAN + 3 * DAY_MS)
    const rows = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))
    let prev: string | null = null
    for (const row of rows) {
      if (row.seq === 1) continue
      const hash = await auditRowHash(prev, row)
      await p.db
        .update(auditLog)
        .set({ prevHash: prev, rowHash: hash })
        .where(eq(auditLog.seq, row.seq))
      prev = hash
    }

    const archives = await archiveExpiredAudit(p, { now: NOW })
    const result = await retainExpiredAudit(p, { archives })
    expect(result).toMatchObject({ deleted: 2, months: ["2023-01"] })
    expect(await seqs(p)).toEqual([1, 4])
    const [unsealed] = await p.db.select().from(auditLog).where(eq(auditLog.seq, 1))
    expect(unsealed?.rowHash).toBeNull()
  })

  it("keeps the newest sealed row and the pruned head link, so a bounded verify passes", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await addRow(p, "b", JAN + DAY_MS)
    await addRow(p, "c", FEB)
    await addRow(p, "d", FEB + DAY_MS)
    await addRow(p, "e", RECENT)
    await addRow(p, "f", RECENT + DAY_MS)
    await seal(p)

    const archives = await archiveExpiredAudit(p, { now: NOW })
    const lastArchived = Math.max(...archives.map((archive) => archive.lastSeq))
    const result = await retainExpiredAudit(p, { archives })
    expect(result).toMatchObject({ deleted: 3, months: ["2023-01", "2023-02"] })
    expect(await seqs(p)).toEqual([4, 5, 6])

    // The row after a pruned prefix links to a deleted hash: a full scan reports the break.
    await expect(verifyChain(p.db)).resolves.toEqual({ ok: false, checked: 0, firstBadSeq: 4 })
    // `from` = pruned head + 1 resolves it: the retained row 4 pins `prev_hash`.
    await expect(verifyChain(p.db, { from: lastArchived + 1 })).resolves.toEqual({
      ok: true,
      checked: 2,
    })

    const object = await p.storage.get(archives[1]?.key ?? "")
    const header = await readArchiveObject(p.storage, archives[1]?.key ?? "")
    expect(header?.header.tailHash).toBe(
      (await p.db.select().from(auditLog).where(eq(auditLog.seq, 4)))[0]?.rowHash,
    )
    expect(object).not.toBeNull()
  })

  it("converges: a retry prunes the leftovers, a later run prunes the old boundary", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await addRow(p, "b", JAN + DAY_MS)
    await addRow(p, "c", FEB)
    await addRow(p, "d", RECENT)
    await seal(p)

    const archives = await archiveExpiredAudit(p, { now: NOW })
    const first = await retainExpiredAudit(p, { archives })
    expect(first).toMatchObject({ deleted: 2, months: ["2023-01"] })
    expect(await seqs(p)).toEqual([3, 4])

    const second = await retainExpiredAudit(p, { archives })
    expect(second).toEqual({
      deleted: 0,
      months: [],
      skipped: [
        { month: "2023-01", reason: "nothing-to-delete" },
        { month: "2023-02", reason: "nothing-to-delete" },
      ],
    })

    await addRow(p, "e", Date.UTC(2023, 2, 10, 12))
    const [row4] = await p.db.select().from(auditLog).where(eq(auditLog.seq, 4))
    const [row5] = await p.db.select().from(auditLog).where(eq(auditLog.seq, 5))
    if (!row4?.rowHash || !row5) throw new Error("seed rows missing")
    const hash5 = await auditRowHash(row4.rowHash, row5)
    await p.db
      .update(auditLog)
      .set({ prevHash: row4.rowHash, rowHash: hash5 })
      .where(eq(auditLog.seq, 5))

    const later = await archiveExpiredAudit(p, { now: NOW })
    expect(later.map((a) => [a.month, a.status])).toEqual([
      ["2023-02", "existing"],
      ["2023-03", "written"],
    ])
    const third = await retainExpiredAudit(p, { archives: later })
    expect(third).toMatchObject({ deleted: 1, months: ["2023-02"] })
    expect(await seqs(p)).toEqual([4, 5])
  })
})
