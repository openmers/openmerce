import { auditLog } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { asc, eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { archiveExpiredAudit, archiveKey, expiryCutoff } from "./archive"
import { auditStatement } from "./auditStatement"
import { auditRowHash } from "./chain"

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

/** Chains the given rows in seq order, as the sealing job does. */
async function seal(p: Platform, only?: readonly number[]): Promise<void> {
  const rows = await p.db.select().from(auditLog).orderBy(asc(auditLog.seq))
  let prev: string | null = null
  for (const row of rows) {
    if (only !== undefined && !only.includes(row.seq)) continue
    const hash = await auditRowHash(prev, row)
    await p.db
      .update(auditLog)
      .set({ prevHash: prev, rowHash: hash })
      .where(eq(auditLog.seq, row.seq))
    prev = hash
  }
}

async function gunzip(bytes: ArrayBuffer): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
  return await new Response(stream).text()
}

describeOnTargets("audit monthly archive", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("writes one gzip NDJSON object per expired month", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await addRow(p, "b", JAN + DAY_MS)
    await addRow(p, "c", FEB)
    await addRow(p, "recent", RECENT)
    await seal(p)

    const archives = await archiveExpiredAudit(p, { now: NOW })
    expect(archives.map((a) => [a.month, a.status, a.count])).toEqual([
      ["2023-01", "written", 2],
      ["2023-02", "written", 1],
    ])
    expect(archives.map((a) => a.key)).toEqual([
      "private/audit/2023-01.ndjson.gz",
      "private/audit/2023-02.ndjson.gz",
    ])
    expect(archives[0]?.firstSeq).toBe(1)
    expect(archives[0]?.lastSeq).toBe(2)
    expect(archives[0]?.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(p.storage.keys().sort()).toEqual(archives.map((a) => a.key).sort())

    const object = await p.storage.get(archiveKey("2023-01"))
    if (!object) throw new Error("archive object missing")
    const lines = (await gunzip(await new Response(object.body).arrayBuffer())).trim().split("\n")
    expect(lines).toHaveLength(3)
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      version: 1,
      month: "2023-01",
      firstSeq: 1,
      lastSeq: 2,
      count: 2,
    })
    expect((await p.db.select().from(auditLog)).length).toBe(4)
  })

  it("is idempotent per month: a second run keeps the object", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await addRow(p, "b", FEB)
    await seal(p)

    const first = await archiveExpiredAudit(p, { now: NOW })
    const second = await archiveExpiredAudit(p, { now: NOW })
    expect(second.map((a) => a.status)).toEqual(["existing", "existing"])
    expect(second.map((a) => a.sha256)).toEqual(first.map((a) => a.sha256))
    expect(second.map((a) => a.count)).toEqual(first.map((a) => a.count))
    expect(p.storage.keys()).toHaveLength(2)
  })

  it("archives sealed rows only and ignores an unsealed older row", async () => {
    const p = platform()
    await addRow(p, "unsealed", JAN)
    await addRow(p, "a", JAN + DAY_MS)
    await addRow(p, "b", JAN + 2 * DAY_MS)
    await seal(p, [2, 3])

    const [archive] = await archiveExpiredAudit(p, { now: NOW })
    expect(archive).toMatchObject({ month: "2023-01", count: 2, firstSeq: 2, lastSeq: 3 })
    const [unsealed] = await p.db.select().from(auditLog).where(eq(auditLog.seq, 1))
    expect(unsealed?.rowHash).toBeNull()
  })

  it("rejects and writes nothing when the storage write fails", async () => {
    const p = platform()
    await addRow(p, "a", JAN)
    await seal(p)
    p.storage.put = async () => {
      throw new Error("storage down")
    }

    await expect(archiveExpiredAudit(p, { now: NOW })).rejects.toThrow("storage down")
    expect(p.storage.keys()).toHaveLength(0)
    expect(await p.db.select().from(auditLog)).toHaveLength(1)
  })

  it("aligns the cutoff to a month start", () => {
    const cutoff = expiryCutoff(NOW, 730)
    expect(cutoff).toBe(Date.UTC(2024, 11, 1))
    expect(expiryCutoff(NOW, 1)).toBe(Date.UTC(2026, 11, 1))
  })
})
