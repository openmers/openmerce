import { auditLog } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { asc, eq } from "drizzle-orm"
import { expect, it } from "vitest"
import type { AtomicStatement } from "../../platform"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { auditStatement } from "./auditStatement"
import { sealAuditLog } from "./seal"
import { verifyChain } from "./verifyChain"

const NOW = 1_700_000_000_000

type TestPlatform = ReturnType<typeof sqlitePlatform>

async function insertRows(p: TestPlatform, count: number, from = 1): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    const n = from + i
    await p.atomic([
      auditStatement(
        p.db,
        {
          publicId: `aud_${n}`,
          actor: { type: "admin", id: 1 },
          action: `test:write:${n}`,
        },
        NOW + n,
      ),
    ])
  }
}

/**
 * Two runners that both read the unsealed rows before either writes: `atomic()` waits until both
 * have reached it, which forces the lost-race path of the conditional update.
 */
function gatedPair(base: TestPlatform) {
  let arrived = 0
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const wrap = () => ({
    db: base.db,
    async atomic(stmts: readonly AtomicStatement[]): Promise<number[]> {
      arrived += 1
      if (arrived === 2) release()
      await gate
      return base.atomic(stmts)
    },
  })
  return [wrap(), wrap()] as const
}

describeOnTargets("sealAuditLog", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("seals unsealed rows in seq order; verifyChain passes afterwards", async () => {
    const p = platform()
    await insertRows(p, 3)

    const result = await sealAuditLog(p)
    expect(result).toEqual({ sealed: 3, batches: 1, caughtUp: true })

    const rows = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))
    expect(rows.map((row) => row.seq)).toEqual([1, 2, 3])
    expect(rows[0]?.prevHash).toBeNull()
    expect(rows[1]?.prevHash).toBe(rows[0]?.rowHash)
    expect(rows[2]?.prevHash).toBe(rows[1]?.rowHash)
    await expect(verifyChain(p.db)).resolves.toEqual({ ok: true, checked: 3 })
  })

  it("is idempotent: a second run finds nothing and writes nothing", async () => {
    const p = platform()
    await insertRows(p, 2)
    await sealAuditLog(p)
    const before = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))

    await expect(sealAuditLog(p)).resolves.toEqual({ sealed: 0, batches: 0, caughtUp: true })
    expect(await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))).toEqual(before)
  })

  it("two concurrent runners do not double-seal or fork the chain", async () => {
    const p = platform()
    await insertRows(p, 5)
    const [a, b] = gatedPair(p)

    const results = await Promise.all([sealAuditLog(a), sealAuditLog(b)])
    expect(results.map((r) => r.sealed).sort((x, y) => x - y)).toEqual([0, 5])
    expect(results.reduce((sum, r) => sum + r.sealed, 0)).toBe(5)

    const rows = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))
    expect(rows.every((row) => row.rowHash !== null)).toBe(true)
    expect(rows[1]?.prevHash).toBe(rows[0]?.rowHash)
    await expect(verifyChain(p.db)).resolves.toEqual({ ok: true, checked: 5 })
  })

  it("resumes after a crash between batches", async () => {
    const p = platform()
    await insertRows(p, 5)

    const first = await sealAuditLog(p, { batchSize: 2, maxBatches: 1 })
    expect(first).toEqual({ sealed: 2, batches: 1, caughtUp: false })
    expect((await p.db.select().from(auditLog)).filter((row) => row.rowHash !== null)).toHaveLength(
      2,
    )

    const rest = await sealAuditLog(p)
    expect(rest).toEqual({ sealed: 3, batches: 1, caughtUp: true })
    await expect(verifyChain(p.db)).resolves.toEqual({ ok: true, checked: 5 })
  })

  it("continues the chain for rows written after the last seal", async () => {
    const p = platform()
    await insertRows(p, 2)
    await sealAuditLog(p)
    await insertRows(p, 1, 3)

    await expect(sealAuditLog(p)).resolves.toEqual({ sealed: 1, batches: 1, caughtUp: true })

    const rows = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))
    expect(rows[2]?.prevHash).toBe(rows[1]?.rowHash)
    await expect(verifyChain(p.db)).resolves.toEqual({ ok: true, checked: 3 })
  })

  it("detects a tampered row after sealing", async () => {
    const p = platform()
    await insertRows(p, 3)
    await sealAuditLog(p)
    await p.db.update(auditLog).set({ action: "test:tampered" }).where(eq(auditLog.seq, 2))

    const result = await verifyChain(p.db)
    expect(result.ok).toBe(false)
    expect(result.firstBadSeq).toBe(2)
  })
})
