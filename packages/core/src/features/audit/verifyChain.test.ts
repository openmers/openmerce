import { auditLog } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { asc, eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { auditStatement } from "./auditStatement"
import { auditRowHash } from "./chain"
import { verifyChain } from "./verifyChain"

const NOW = 1_700_000_000_000

type Platform = ReturnType<typeof sqlitePlatform>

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

  const rows = await platform.db.select().from(auditLog).orderBy(asc(auditLog.seq))
  let prevHash: string | null = null
  for (const row of rows) {
    const rowHash = await auditRowHash(prevHash, row)
    await platform.db.update(auditLog).set({ prevHash, rowHash }).where(eq(auditLog.seq, row.seq))
    prevHash = rowHash
  }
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
})
