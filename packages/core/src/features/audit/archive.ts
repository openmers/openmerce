import { auditAnchors, auditLog } from "@openmers/db"
import { and, asc, gte, isNotNull, lt } from "drizzle-orm"
import type { Platform, Storage } from "../../platform"
import { type AuditRow, canonicalJson } from "./chain"

export const DEFAULT_AUDIT_RETENTION_DAYS = 730

const DAY_MS = 86_400_000

/** One `private/audit/YYYY-MM.ndjson.gz` object. `count` is sealed audit rows, anchors are extra lines. */
export type AuditArchive = {
  month: string
  key: string
  count: number
  firstSeq: number
  lastSeq: number
  /** SHA-256 of the stored gzip bytes; retention deletes only when the object still hashes to this. */
  sha256: string
  status: "written" | "existing"
}

export type ArchiveAuditInput = {
  now: number
  /**
   * `audit.retention_days` setting. Passed in by the composition root: the dependency manifest forbids
   * `audit -> settings`, so this module never reads the setting itself.
   */
  retentionDays?: number
}

/** First line of the gzip payload: the month's bounds and the chain link on both sides. */
export type AuditArchiveHeader = {
  version: 1
  month: string
  firstSeq: number
  lastSeq: number
  count: number
  /** `prev_hash` of the first archived row; `null` when the archive starts at the chain head. */
  headPrevHash: string | null
  /** `row_hash` of the last archived row, so a pruned tail can be checked against the file. */
  tailHash: string
}

export type ReadArchive = { sha256: string; header: AuditArchiveHeader }

export function monthStart(ms: number): number {
  const date = new Date(ms)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
}

export function monthKey(ms: number): string {
  const date = new Date(ms)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}

export function archiveKey(month: string): string {
  return `private/audit/${month}.ndjson.gz`
}

/**
 * Start of the first month that is older than the window. Whole months only: a partially expired
 * month would force a rewrite of an object that already holds the earlier rows, so the effective
 * retention can be up to a month longer than `retentionDays`.
 */
export function expiryCutoff(now: number, retentionDays = DEFAULT_AUDIT_RETENTION_DAYS): number {
  return monthStart(now - retentionDays * DAY_MS)
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("")
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", bytes))
}

async function gzip(text: string): Promise<ArrayBuffer> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))
  return await new Response(stream).arrayBuffer()
}

async function gunzipText(bytes: ArrayBuffer): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
  return await new Response(stream).text()
}

function isHeader(value: unknown): value is AuditArchiveHeader {
  if (typeof value !== "object" || value === null) return false
  const h = value as Record<string, unknown>
  return (
    h.version === 1 &&
    typeof h.month === "string" &&
    typeof h.firstSeq === "number" &&
    typeof h.lastSeq === "number" &&
    typeof h.count === "number" &&
    (h.headPrevHash === null || typeof h.headPrevHash === "string") &&
    typeof h.tailHash === "string"
  )
}

/** Reads an archive back: object SHA-256 over the gzip bytes plus the parsed header. `null` if missing. */
export async function readArchiveObject(
  storage: Storage,
  key: string,
): Promise<ReadArchive | null> {
  const object = await storage.get(key)
  if (!object) return null
  const bytes = await new Response(object.body).arrayBuffer()
  const [firstLine = ""] = (await gunzipText(bytes)).split("\n")
  let header: unknown
  try {
    header = JSON.parse(firstLine)
  } catch {
    throw new Error(`audit archive header could not be read: ${key}`)
  }
  if (!isHeader(header)) throw new Error(`audit archive header is invalid: ${key}`)
  return { sha256: await sha256Hex(bytes), header }
}

function monthRange(month: string): { start: number; end: number } {
  const start = Date.parse(`${month}-01T00:00:00.000Z`)
  const date = new Date(start)
  return { start, end: Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) }
}

function linesFor(
  header: AuditArchiveHeader,
  rows: readonly AuditRow[],
  anchors: readonly unknown[],
): string {
  return [
    canonicalJson(header),
    ...rows.map((row) => canonicalJson({ kind: "row", row })),
    ...anchors.map((anchor) => canonicalJson({ kind: "anchor", anchor })),
  ].join("\n")
}

/**
 * Archives every sealed row older than the retention window into one gzip NDJSON object per UTC
 * month. Unsealed rows are never archived (the sealing job owns them).
 *
 * Idempotent per month: if the object already exists it is read back and returned unchanged, so a
 * retried job cannot rewrite a file whose earlier rows were already pruned. A failure (storage,
 * hashing, malformed existing object) rejects; the caller must not run retention then.
 */
export async function archiveExpiredAudit(
  p: Pick<Platform, "db" | "storage">,
  input: ArchiveAuditInput,
): Promise<AuditArchive[]> {
  const cutoff = expiryCutoff(input.now, input.retentionDays ?? DEFAULT_AUDIT_RETENTION_DAYS)
  const rows = await p.db
    .select()
    .from(auditLog)
    .where(and(isNotNull(auditLog.rowHash), lt(auditLog.createdAt, cutoff)))
    .orderBy(asc(auditLog.seq))

  const groups = new Map<string, AuditRow[]>()
  for (const row of rows) {
    const month = monthKey(row.createdAt)
    const group = groups.get(month)
    if (group) group.push(row)
    else groups.set(month, [row])
  }

  const archives: AuditArchive[] = []
  for (const [month, monthRows] of groups) {
    const key = archiveKey(month)
    // `head` is cheaper than a read; the object is only opened when it already exists.
    if (await p.storage.head(key)) {
      const existing = await readArchiveObject(p.storage, key)
      if (!existing) throw new Error(`audit archive disappeared: ${key}`)
      archives.push({
        month,
        key,
        count: existing.header.count,
        firstSeq: existing.header.firstSeq,
        lastSeq: existing.header.lastSeq,
        sha256: existing.sha256,
        status: "existing",
      })
      continue
    }

    const first = monthRows[0]
    const last = monthRows[monthRows.length - 1]
    if (!first || !last || last.rowHash === null)
      throw new Error(`audit archive has no bounds: ${key}`)

    const { start, end } = monthRange(month)
    const anchors = await p.db
      .select()
      .from(auditAnchors)
      .where(and(gte(auditAnchors.day, start), lt(auditAnchors.day, end)))
      .orderBy(asc(auditAnchors.day))

    const header: AuditArchiveHeader = {
      version: 1,
      month,
      firstSeq: first.seq,
      lastSeq: last.seq,
      count: monthRows.length,
      headPrevHash: first.prevHash,
      tailHash: last.rowHash,
    }
    const bytes = await gzip(linesFor(header, monthRows, anchors))
    await p.storage.put(key, bytes, { contentType: "application/gzip" })
    archives.push({
      month,
      key,
      count: header.count,
      firstSeq: header.firstSeq,
      lastSeq: header.lastSeq,
      sha256: await sha256Hex(bytes),
      status: "written",
    })
  }

  return archives
}
