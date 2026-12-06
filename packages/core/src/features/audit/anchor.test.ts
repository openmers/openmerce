import { auditAnchors, auditLog } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { asc, eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { anchorDay, anchorSignature, verifyAnchors, writeAnchor } from "./anchor"
import { archiveExpiredAudit } from "./archive"
import { auditStatement } from "./auditStatement"
import { auditRowHash } from "./chain"
import { retainExpiredAudit } from "./retention"
import { verifyChain } from "./verifyChain"

const NOW = 1_700_000_000_000
const LATER = Date.UTC(2026, 11, 6, 12)
const OLD = Date.UTC(2023, 0, 15, 12)
const RECENT = Date.UTC(2026, 11, 1, 12)
const KEK = "test-kek-0123456789abcdef0123456789abcdef"

type Platform = ReturnType<typeof sqlitePlatform>

/** Recomputes the whole chain in seq order, as the sealing job does. */
async function reseal(platform: Platform): Promise<void> {
  const rows = await platform.db.select().from(auditLog).orderBy(asc(auditLog.seq))
  let prevHash: string | null = null
  for (const row of rows) {
    const rowHash = await auditRowHash(prevHash, row)
    await platform.db.update(auditLog).set({ prevHash, rowHash }).where(eq(auditLog.seq, row.seq))
    prevHash = rowHash
  }
}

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
  await reseal(platform)
}

describeOnTargets("audit anchors", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("anchors the latest sealed row once per UTC day", async () => {
    const p = platform()
    await sealedChain(p)
    p.secrets = { kek: KEK }

    const first = await writeAnchor(p, NOW)
    expect(first.status).toBe("written")
    const rows = await p.db.select().from(auditAnchors)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ day: anchorDay(NOW), lastSeq: 3, lastHash: expect.any(String) })
    expect(rows[0]?.signature).toMatch(/^[0-9a-f]{64}$/)

    const again = await writeAnchor(p, NOW + 60_000)
    expect(again.status).toBe("exists")
    expect(await p.db.select().from(auditAnchors)).toHaveLength(1)
  })

  it("writes no anchor without a KEK (vault asleep)", async () => {
    const p = platform()
    await sealedChain(p)
    await expect(writeAnchor(p, NOW)).resolves.toEqual({
      status: "skipped",
      reason: "vault-asleep",
    })
    expect(await p.db.select().from(auditAnchors)).toHaveLength(0)
  })

  it("writes no anchor for an empty chain", async () => {
    const p = platform()
    p.secrets = { kek: KEK }
    await expect(writeAnchor(p, NOW)).resolves.toEqual({
      status: "skipped",
      reason: "empty-chain",
    })
  })

  it("verifyChain recomputes anchors when given a KEK", async () => {
    const p = platform()
    await sealedChain(p)
    p.secrets = { kek: KEK }
    await writeAnchor(p, NOW)

    await expect(verifyChain(p.db, { kek: KEK })).resolves.toEqual({
      ok: true,
      checked: 3,
      anchors: { ok: true, checked: 1 },
    })
  })

  it("detects a deleted tail that the chain alone cannot see", async () => {
    const p = platform()
    await sealedChain(p)
    p.secrets = { kek: KEK }
    await writeAnchor(p, NOW)
    await p.db.delete(auditLog).where(eq(auditLog.seq, 3))

    const result = await verifyChain(p.db, { kek: KEK })
    expect(result.ok).toBe(false)
    expect(result.firstBadSeq).toBeUndefined()
    expect(result.anchors).toEqual({
      ok: false,
      checked: 0,
      firstBad: { day: anchorDay(NOW), lastSeq: 3, reason: "deleted-tail" },
    })
  })

  it("detects rewritten rows that were re-sealed (anchor hash changed)", async () => {
    const p = platform()
    await sealedChain(p)
    p.secrets = { kek: KEK }
    await writeAnchor(p, NOW)
    await p.db.update(auditLog).set({ action: "settings:rewritten" }).where(eq(auditLog.seq, 2))
    await reseal(p)

    const result = await verifyChain(p.db, { kek: KEK })
    expect(result.ok).toBe(false)
    expect(result.anchors?.firstBad).toEqual({
      day: anchorDay(NOW),
      lastSeq: 3,
      reason: "changed-hash",
    })
  })

  it("detects a forged anchor with a wrong HMAC", async () => {
    const p = platform()
    await sealedChain(p)
    p.secrets = { kek: KEK }
    await writeAnchor(p, NOW)
    await p.db
      .update(auditAnchors)
      .set({ signature: "00".repeat(32) })
      .where(eq(auditAnchors.day, anchorDay(NOW)))

    await expect(verifyAnchors(p.db, { kek: KEK })).resolves.toMatchObject({
      ok: false,
      firstBad: { reason: "forged-signature" },
    })
  })

  it("only checks anchors whose last_seq is in the range", async () => {
    const p = platform()
    await sealedChain(p)
    p.secrets = { kek: KEK }
    await writeAnchor(p, NOW)

    await expect(verifyChain(p.db, { from: 1, to: 2, kek: KEK })).resolves.toEqual({
      ok: true,
      checked: 2,
      anchors: { ok: true, checked: 0 },
    })
  })

  it("checks an anchor inside a pruned range against its archive", async () => {
    const p = platform()
    await p.atomic([
      auditStatement(
        p.db,
        { publicId: "aud_old_1", actor: { type: "system" }, action: "test:old:1" },
        OLD,
      ),
      auditStatement(
        p.db,
        { publicId: "aud_old_2", actor: { type: "system" }, action: "test:old:2" },
        OLD + 1,
      ),
      auditStatement(
        p.db,
        { publicId: "aud_new", actor: { type: "system" }, action: "test:new" },
        RECENT,
      ),
    ])
    await reseal(p)

    const [first] = await p.db.select().from(auditLog).where(eq(auditLog.seq, 1))
    if (!first?.rowHash) throw new Error("first row was not sealed")
    const day = anchorDay(OLD)
    const signature = await anchorSignature(KEK, { day, lastSeq: 1, lastHash: first.rowHash })
    await p.db.insert(auditAnchors).values({
      day,
      lastSeq: 1,
      lastHash: first.rowHash,
      signature,
      createdAt: OLD,
    })

    const archives = await archiveExpiredAudit(p, { now: LATER })
    await retainExpiredAudit(p, { archives })
    expect((await p.db.select().from(auditLog)).map((row) => row.seq)).toEqual([2, 3])

    await expect(verifyChain(p.db, { kek: KEK, storage: p.storage })).resolves.toMatchObject({
      ok: true,
      anchors: { ok: true, checked: 1 },
    })

    const changed = "f".repeat(64)
    const changedSig = await anchorSignature(KEK, { day, lastSeq: 1, lastHash: changed })
    await p.db
      .update(auditAnchors)
      .set({ lastHash: changed, signature: changedSig })
      .where(eq(auditAnchors.day, day))
    await expect(verifyAnchors(p.db, { kek: KEK, storage: p.storage })).resolves.toMatchObject({
      ok: false,
      firstBad: { day, lastSeq: 1, reason: "changed-hash" },
    })
  })
})
