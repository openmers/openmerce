import { describe, expect, it } from "vitest"
import { memoryStorage } from "../media/storage/drivers/memory"
import type { AuditArchive } from "./archive"
import { archiveKey } from "./archive"
import {
  type AuditArchiveContent,
  archiveMonthKeys,
  descriptorMatches,
  findArchiveContent,
  readArchiveContent,
  verifyArchiveContent,
} from "./archiveProof"
import { type AuditRow, auditRowHash } from "./chain"

const MONTH = "2023-01"
const KEY = archiveKey(MONTH)

function auditRow(seq: number): AuditRow {
  return {
    seq,
    publicId: `aud_${seq}`,
    actorType: "admin",
    actorId: 1,
    viaAppInstallationId: null,
    onBehalfCustomerId: null,
    action: `test:${seq}`,
    entityType: null,
    entityPublicId: null,
    channelId: null,
    before: null,
    after: null,
    requestId: null,
    createdAt: Date.UTC(2023, 0, seq),
    prevHash: null,
    rowHash: null,
  }
}

/** Chains rows in the given order, so only the property under test is broken. */
async function content(seqs: readonly number[]): Promise<AuditArchiveContent> {
  let prev: string | null = null
  const rows = []
  for (const seq of seqs) {
    const row = auditRow(seq)
    const rowHash = await auditRowHash(prev, row)
    rows.push({ seq, rowHash, row: { ...row, prevHash: prev, rowHash } })
    prev = rowHash
  }
  const firstSeq = seqs[0] ?? 0
  const lastSeq = seqs[seqs.length - 1] ?? 0
  return {
    sha256: "a".repeat(64),
    header: {
      version: 1,
      month: MONTH,
      firstSeq,
      lastSeq,
      count: seqs.length,
      headPrevHash: null,
      tailHash: prev ?? "",
    },
    rows,
  }
}

async function gzip(text: string): Promise<ArrayBuffer> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))
  return await new Response(stream).arrayBuffer()
}

function ndjson(c: AuditArchiveContent): string {
  const lines = [c.header, ...c.rows.map((r) => ({ kind: "row", row: r.row }))]
  return `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`
}

describe("verifyArchiveContent", () => {
  it("accepts an intact archive", async () => {
    expect(await verifyArchiveContent(await content([1, 2, 3]), KEY)).toBe(true)
  })

  it("rejects a key that is not the header month's key", async () => {
    const c = await content([1, 2, 3])
    expect(await verifyArchiveContent(c, archiveKey("2023-02"))).toBe(false)
  })

  it("rejects a count that does not describe the stored rows", async () => {
    const c = await content([1, 2, 3])
    expect(await verifyArchiveContent({ ...c, header: { ...c.header, count: 4 } }, KEY)).toBe(false)
    expect(await verifyArchiveContent({ ...c, rows: c.rows.slice(0, 2) }, KEY)).toBe(false)
  })

  it("rejects an empty archive", async () => {
    const c = await content([1])
    expect(
      await verifyArchiveContent({ ...c, header: { ...c.header, count: 0 }, rows: [] }, KEY),
    ).toBe(false)
  })

  it("rejects seq bounds that disagree with the rows", async () => {
    const c = await content([1, 2, 3])
    expect(await verifyArchiveContent({ ...c, header: { ...c.header, firstSeq: 0 } }, KEY)).toBe(
      false,
    )
    expect(await verifyArchiveContent({ ...c, header: { ...c.header, lastSeq: 4 } }, KEY)).toBe(
      false,
    )
    expect(
      await verifyArchiveContent({ ...c, header: { ...c.header, firstSeq: 4, lastSeq: 3 } }, KEY),
    ).toBe(false)
  })

  it("rejects out-of-order or repeated seqs even with a consistent chain", async () => {
    expect(await verifyArchiveContent(await content([1, 3, 2, 4]), KEY)).toBe(false)
    expect(await verifyArchiveContent(await content([1, 2, 2, 3]), KEY)).toBe(false)
  })

  it("rejects a rewritten row, row hash or tail hash", async () => {
    const c = await content([1, 2, 3])
    const [first, ...rest] = c.rows
    if (!first) throw new Error("fixture")
    const edited = { ...first, row: { ...first.row, action: "test:edited" } }
    expect(await verifyArchiveContent({ ...c, rows: [edited, ...rest] }, KEY)).toBe(false)
    const rehashed = { ...first, rowHash: "b".repeat(64) }
    expect(await verifyArchiveContent({ ...c, rows: [rehashed, ...rest] }, KEY)).toBe(false)
    const tail = { ...c.header, tailHash: "c".repeat(64) }
    expect(await verifyArchiveContent({ ...c, header: tail }, KEY)).toBe(false)
    const head = { ...c.header, headPrevHash: "d".repeat(64) }
    expect(await verifyArchiveContent({ ...c, header: head }, KEY)).toBe(false)
  })
})

describe("descriptorMatches", () => {
  const descriptor = (c: AuditArchiveContent): AuditArchive => ({
    month: MONTH,
    key: KEY,
    count: c.header.count,
    firstSeq: c.header.firstSeq,
    lastSeq: c.header.lastSeq,
    sha256: c.sha256,
    status: "written",
  })

  it("passes without a descriptor for the key", async () => {
    const c = await content([1, 2])
    expect(descriptorMatches(undefined, KEY, c)).toBe(true)
    expect(descriptorMatches([{ ...descriptor(c), key: archiveKey("2023-02") }], KEY, c)).toBe(true)
  })

  it("rejects a descriptor that disagrees on sha256, count or seq bounds", async () => {
    const c = await content([1, 2])
    const d = descriptor(c)
    expect(descriptorMatches([d], KEY, c)).toBe(true)
    expect(descriptorMatches([{ ...d, sha256: "f".repeat(64) }], KEY, c)).toBe(false)
    expect(descriptorMatches([{ ...d, count: 3 }], KEY, c)).toBe(false)
    expect(descriptorMatches([{ ...d, firstSeq: 0 }], KEY, c)).toBe(false)
    expect(descriptorMatches([{ ...d, lastSeq: 3 }], KEY, c)).toBe(false)
  })
})

describe("archiveMonthKeys", () => {
  it("walks back across a year boundary, newest first", () => {
    expect(archiveMonthKeys(Date.UTC(2024, 1, 29, 23), 4)).toEqual([
      archiveKey("2024-02"),
      archiveKey("2024-01"),
      archiveKey("2023-12"),
      archiveKey("2023-11"),
    ])
  })

  it("probes the whole retention window by default", () => {
    const keys = archiveMonthKeys(Date.UTC(2026, 0, 1))
    expect(keys[0]).toBe(archiveKey("2026-01"))
    expect(keys.length).toBeGreaterThanOrEqual(120)
  })
})

describe("findArchiveContent", () => {
  it("skips missing, corrupt and tampered objects", async () => {
    const storage = memoryStorage()
    const good = await content([1, 2])
    const keys = [archiveKey("2023-04"), archiveKey("2023-03"), archiveKey("2023-02"), KEY]
    await storage.put(archiveKey("2023-03"), "not gzip")
    const tampered = { ...good, header: { ...good.header, month: "2023-02", count: 5 } }
    await storage.put(archiveKey("2023-02"), await gzip(ndjson(tampered)))
    await storage.put(KEY, await gzip(ndjson(good)))

    const found = await findArchiveContent(storage, keys, () => true)
    expect(found?.key).toBe(KEY)
    expect(found?.content.rows.map((r) => r.seq)).toEqual([1, 2])
    expect(found?.content.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it("skips an object with an invalid header or a non-JSON line", async () => {
    const storage = memoryStorage()
    await storage.put(KEY, await gzip(`${JSON.stringify({ version: 2 })}\n`))
    await expect(readArchiveContent(storage, KEY)).rejects.toThrow(/header is invalid/)
    expect(await findArchiveContent(storage, [KEY], () => true)).toBeUndefined()

    const good = await content([1])
    await storage.put(KEY, await gzip(`${ndjson(good)}{broken\n`))
    await expect(readArchiveContent(storage, KEY)).rejects.toThrow(/line is not JSON/)
    expect(await findArchiveContent(storage, [KEY], () => true)).toBeUndefined()
  })

  it("returns undefined when no valid object passes match", async () => {
    const storage = memoryStorage()
    await storage.put(KEY, await gzip(ndjson(await content([1, 2]))))
    expect(await findArchiveContent(storage, [KEY], () => false)).toBeUndefined()
    expect(await readArchiveContent(storage, archiveKey("2023-02"))).toBeNull()
  })
})
