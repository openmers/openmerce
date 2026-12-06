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

const NOW = 1_700_000_000_000
const DAY_MS = 86_400_000
const LATER = Date.UTC(2026, 11, 6, 12)
const OLD = Date.UTC(2023, 0, 15, 12)
const RECENT = Date.UTC(2026, 11, 1, 12)

type Platform = ReturnType<typeof sqlitePlatform>

/** Inserts one audit row at a chosen time. */
async function addRow(p: Platform, name: string, createdAt: number): Promise<void> {
  await p.atomic([
    auditStatement(
      p.db,
      { publicId: `aud_${name}`, actor: { type: "admin", id: 1 }, action: `test:${name}` },
      createdAt,
    ),
  ])
}

/** Seals every row in seq order, the way the sealing job will. */
async function sealAll(p: Platform): Promise<void> {
  const rows = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))
  let prevHash: string | null = null
  for (const row of rows) {
    const rowHash = await auditRowHash(prevHash, row)
    await p.db.update(auditLog).set({ prevHash, rowHash }).where(eq(auditLog.seq, row.seq))
    prevHash = rowHash
  }
}

/** Inserts three audit rows, then seals them in seq order the way the sealing job will. */
async function sealedChain(platform: Platform, count = 3): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await platform.atomic([
      auditStatement(
        platform.db,
        {
          publicId: `aud_${i + 1}`,
          actor: { type: "admin", id: 1 },
          action: `settings:write:${i + 1}`,
          entityType: "setting",
          entityPublicId: "global:0:store.name",
        },
        NOW + i,
      ),
    ])
  }
  await sealAll(platform)
}

describeOnTargets("audit chain verification", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("accepts an intact sealed chain", async () => {
    const p = platform()
    await sealedChain(p)
    await expect(verifyChain(p.db)).resolves.toEqual({ ok: true, checked: 3 })
    await expect(verifyChain(p.db, { from: 2, to: 2 })).resolves.toEqual({
      ok: true,
      checked: 1,
    })
  })

  it("detects a tampered row at its seq", async () => {
    const p = platform()
    await sealedChain(p)
    await p.db.update(auditLog).set({ action: "settings:tampered" }).where(eq(auditLog.seq, 2))
    await expect(verifyChain(p.db)).resolves.toEqual({
      ok: false,
      checked: 1,
      firstBadSeq: 2,
    })
  })

  it("detects a deleted row at the missing seq", async () => {
    const p = platform()
    await sealedChain(p)
    await p.db.delete(auditLog).where(eq(auditLog.seq, 2))
    await expect(verifyChain(p.db)).resolves.toEqual({
      ok: false,
      checked: 1,
      firstBadSeq: 2,
    })
  })

  it("detects reordered seq values at the first swapped seq", async () => {
    const p = platform()
    await sealedChain(p)
    await p.db.update(auditLog).set({ seq: 99 }).where(eq(auditLog.seq, 2))
    await p.db.update(auditLog).set({ seq: 2 }).where(eq(auditLog.seq, 3))
    await p.db.update(auditLog).set({ seq: 3 }).where(eq(auditLog.seq, 99))
    await expect(verifyChain(p.db)).resolves.toEqual({
      ok: false,
      checked: 1,
      firstBadSeq: 2,
    })
  })

  it("detects a deleted head when `from` pins the start", async () => {
    const p = platform()
    await sealedChain(p)
    await p.db.delete(auditLog).where(eq(auditLog.seq, 1))
    await expect(verifyChain(p.db, { from: 1 })).resolves.toEqual({
      ok: false,
      checked: 0,
      firstBadSeq: 1,
    })
  })

  it("accepts a pruned head only when a monthly archive proves it", async () => {
    const p = platform()
    await addRow(p, "a", OLD)
    await addRow(p, "b", OLD + DAY_MS)
    await addRow(p, "c", OLD + 40 * DAY_MS)
    await addRow(p, "d", RECENT)
    await addRow(p, "e", RECENT + DAY_MS)
    await sealAll(p)

    const archives = await archiveExpiredAudit(p, { now: LATER })
    await retainExpiredAudit(p, { archives })
    expect((await p.db.select({ seq: auditLog.seq }).from(auditLog)).map((r) => r.seq)).toEqual([
      3, 4, 5,
    ])

    await expect(verifyChain(p.db, { storage: p.storage })).resolves.toEqual({
      ok: true,
      checked: 3,
    })
    // Without storage the pruned link cannot be proven.
    await expect(verifyChain(p.db)).resolves.toEqual({ ok: false, checked: 0, firstBadSeq: 3 })
  })

  it("detects tampering after retention at the missing seq", async () => {
    const p = platform()
    await addRow(p, "a", OLD)
    await addRow(p, "b", OLD + DAY_MS)
    await addRow(p, "c", OLD + 40 * DAY_MS)
    await addRow(p, "d", RECENT)
    await addRow(p, "e", RECENT + DAY_MS)
    await sealAll(p)
    const archives = await archiveExpiredAudit(p, { now: LATER })
    await retainExpiredAudit(p, { archives })

    await p.db.delete(auditLog).where(eq(auditLog.seq, 4))
    await expect(verifyChain(p.db, { storage: p.storage })).resolves.toEqual({
      ok: false,
      checked: 1,
      firstBadSeq: 4,
    })
  })

  it("rejects a forged archive header and an archive with the wrong hash", async () => {
    const p = platform()
    await addRow(p, "a", OLD)
    await addRow(p, "b", OLD + DAY_MS)
    await addRow(p, "c", OLD + 40 * DAY_MS)
    await addRow(p, "d", RECENT)
    await addRow(p, "e", RECENT + DAY_MS)
    await sealAll(p)
    const archives = await archiveExpiredAudit(p, { now: LATER })
    await retainExpiredAudit(p, { archives })
    const proving = archives.find((archive) => archive.lastSeq === 3)
    if (!proving) throw new Error("archive proving seq 3 is missing")
    // Remove the archived head link so only the February archive can prove the new head (seq 4).
    await p.db.delete(auditLog).where(eq(auditLog.seq, 3))

    const read = await readArchiveObject(p.storage, proving.key)
    if (!read) throw new Error("archive object is missing")
    const forged = JSON.stringify({ ...read.header, tailHash: "00".repeat(32) })
    const stream = new Blob([forged]).stream().pipeThrough(new CompressionStream("gzip"))
    await p.storage.put(proving.key, await new Response(stream).arrayBuffer(), {
      contentType: "application/gzip",
    })
    await expect(verifyChain(p.db, { storage: p.storage })).resolves.toEqual({
      ok: false,
      checked: 0,
      firstBadSeq: 4,
    })

    // A descriptor whose SHA-256 does not match the object cannot prove the head either.
    await expect(
      verifyChain(p.db, {
        storage: p.storage,
        archives: [{ ...proving, sha256: "0".repeat(64) }],
      }),
    ).resolves.toEqual({ ok: false, checked: 0, firstBadSeq: 4 })
  })
})
