import type { Storage } from "../../platform"
import { type AuditArchive, type AuditArchiveHeader, archiveKey, monthKey } from "./archive"
import { type AuditRow, auditRowHash } from "./chain"

/** One archived sealed row: enough to recompute the chain link. */
export type AuditArchiveRow = { seq: number; rowHash: string; row: AuditRow }

/** Full archive object: the gzip SHA-256, the header line and every `kind: "row"` line. */
export type AuditArchiveContent = {
  sha256: string
  header: AuditArchiveHeader
  rows: AuditArchiveRow[]
}

// `audit.retention_days` allows up to 3650 days; probe that whole window when no descriptor is given.
const SEARCH_MONTHS = Math.ceil(3650 / 28) + 2

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("")
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", bytes))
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

function asRow(value: unknown): AuditArchiveRow | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const line = value as Record<string, unknown>
  if (line.kind !== "row") return undefined
  const row = line.row
  if (typeof row !== "object" || row === null) return undefined
  const candidate = row as Record<string, unknown>
  if (typeof candidate.seq !== "number" || typeof candidate.rowHash !== "string") return undefined
  return { seq: candidate.seq, rowHash: candidate.rowHash, row: candidate as AuditRow }
}

/** Reads the archive object back: SHA-256 of the stored bytes plus header and row lines. */
export async function readArchiveContent(
  storage: Storage,
  key: string,
): Promise<AuditArchiveContent | null> {
  const object = await storage.get(key)
  if (!object) return null
  const bytes = await new Response(object.body).arrayBuffer()
  const lines = (await gunzipText(bytes)).split("\n").filter((line) => line.length > 0)
  let header: unknown
  try {
    header = JSON.parse(lines[0] ?? "")
  } catch {
    throw new Error(`audit archive header is not JSON: ${key}`)
  }
  if (!isHeader(header)) throw new Error(`audit archive header is invalid: ${key}`)
  const rows: AuditArchiveRow[] = []
  for (const line of lines.slice(1)) {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      throw new Error(`audit archive line is not JSON: ${key}`)
    }
    const row = asRow(parsed)
    if (row) rows.push(row)
  }
  return { sha256: await sha256Hex(bytes), header, rows }
}

/**
 * Recomputes an archive's own hash chain from `headPrevHash` to `tailHash`.
 * This rejects a rewritten header, a row line with a different hash, and a count that does not
 * describe the lines that are actually stored.
 */
export async function verifyArchiveContent(
  content: AuditArchiveContent,
  key: string,
): Promise<boolean> {
  const { header, rows } = content
  if (key !== archiveKey(header.month)) return false
  if (header.firstSeq > header.lastSeq) return false
  if (header.count !== rows.length || rows.length === 0) return false
  if (rows[0]?.seq !== header.firstSeq) return false
  if (rows[rows.length - 1]?.seq !== header.lastSeq) return false

  let prev = header.headPrevHash
  let lastSeq = header.firstSeq - 1
  for (const entry of rows) {
    if (entry.seq <= lastSeq || entry.seq > header.lastSeq) return false
    if ((await auditRowHash(prev, entry.row)) !== entry.rowHash) return false
    prev = entry.rowHash
    lastSeq = entry.seq
  }
  return prev === header.tailHash
}

/**
 * A descriptor from the archive job, when supplied, must still agree with the object that was
 * read back: SHA-256, count and seq bounds, exactly as retention checks before deleting.
 */
export function descriptorMatches(
  archives: readonly AuditArchive[] | undefined,
  key: string,
  content: AuditArchiveContent,
): boolean {
  const descriptor = archives?.find((archive) => archive.key === key)
  if (!descriptor) return true
  const { header } = content
  return (
    descriptor.sha256 === content.sha256 &&
    descriptor.count === header.count &&
    descriptor.firstSeq === header.firstSeq &&
    descriptor.lastSeq === header.lastSeq
  )
}

/** Candidate archive object keys, newest first, for an archive that may hold a pruned prefix. */
export function archiveMonthKeys(from: number, months = SEARCH_MONTHS): string[] {
  const keys: string[] = []
  const date = new Date(from)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  for (let i = 0; i < months; i += 1) {
    keys.push(archiveKey(monthKey(Date.UTC(year, month - i, 1))))
  }
  return keys
}

/**
 * First readable archive that passes `match`. Missing objects are skipped; malformed or tampered
 * objects never prove anything because `verifyArchiveContent` runs before `match`.
 */
export async function findArchiveContent(
  storage: Storage,
  keys: readonly string[],
  match: (content: AuditArchiveContent, key: string) => boolean,
): Promise<{ content: AuditArchiveContent; key: string } | undefined> {
  for (const key of keys) {
    if (!(await storage.head(key))) continue
    let content: AuditArchiveContent | null
    try {
      content = await readArchiveContent(storage, key)
    } catch {
      continue
    }
    if (!content) continue
    if (!(await verifyArchiveContent(content, key))) continue
    if (match(content, key)) return { content, key }
  }
  return undefined
}
