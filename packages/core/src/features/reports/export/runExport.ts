import { adminUsers, channels } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import type { Platform } from "../../../platform"
import { buildNotifyStatements, EXPORT_LINK_TTL_SECONDS } from "../../notify"
import { enqueueStatement } from "../../outbox"
import { dayBounds } from "../time/dayBounds"
import { REPORT_EXPORT_CLEANUP_EVENT } from "./events"
import { loaderFor } from "./loaders"
import { collectCsv } from "./readers"
import { type ExportKind, isExportKind, RANGE_KINDS, type ReportExportPayload } from "./types"

/** Hard row cap for one export file; the e-mail reports a truncated file instead of cutting silently. */
export const REPORT_EXPORT_MAX_ROWS = 100_000

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const KEY_PREFIX = "private/exports/"

function parsePayload(payload: Record<string, unknown>): ReportExportPayload {
  if (!isExportKind(payload.kind)) throw new Error("INVALID_PAYLOAD: kind")
  const channelId = Number(payload.channelId)
  const adminUserId = Number(payload.adminUserId)
  if (!Number.isSafeInteger(channelId) || channelId <= 0) {
    throw new Error("INVALID_PAYLOAD: channelId")
  }
  if (!Number.isSafeInteger(adminUserId) || adminUserId <= 0) {
    throw new Error("INVALID_PAYLOAD: adminUserId")
  }
  const from =
    typeof payload.from === "string" && DAY_RE.test(payload.from) ? payload.from : undefined
  const to = typeof payload.to === "string" && DAY_RE.test(payload.to) ? payload.to : undefined
  if (RANGE_KINDS.has(payload.kind) && (!from || !to)) {
    throw new Error("INVALID_PAYLOAD: range")
  }
  return { kind: payload.kind, channelId, from, to, adminUserId }
}

async function loadActiveAdmin(
  p: Pick<Platform, "db">,
  adminUserId: number,
): Promise<{ email: string } | null> {
  const [admin] = await p.db
    .select({ email: adminUsers.email, status: adminUsers.status })
    .from(adminUsers)
    .where(eq(adminUsers.id, adminUserId))
    .limit(1)
  const email = admin?.email.trim()
  if (admin?.status !== "active" || !email) return null
  return { email }
}

async function loadChannel(
  p: Pick<Platform, "db">,
  channelId: number,
): Promise<{ timezone: string; code: string } | null> {
  const [row] = await p.db
    .select({ timezone: channels.timezone, code: channels.code })
    .from(channels)
    .where(eq(channels.id, channelId))
    .limit(1)
  return row ?? null
}

/** Predictable retries overwrite one object: the key is a digest of the stable event id. */
export async function exportObjectKey(sourcePublicId: string): Promise<string> {
  const bytes = new TextEncoder().encode(`export:${sourcePublicId}`)
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  const hex = [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("")
  return `${KEY_PREFIX}${hex}.csv`
}

function filenameOf(kind: ExportKind, range: { from?: string; to?: string }): string {
  if (range.from && range.to) return `${kind}-${range.from}_${range.to}.csv`
  return `${kind}-export.csv`
}

/**
 * CSV export worker (05-ticaret/16-raporlama.md section 5): keyset-reads the request channel's data,
 * writes one `private/exports` object, then queues the `export_ready` e-mail for the requesting admin
 * and a delayed cleanup. An inactive requester receives nothing.
 */
export const runReportExport: JobHandler = async (job, ctx) => {
  const payload = parsePayload(job.payload)
  const p = ctx.platform
  const admin = await loadActiveAdmin(p, payload.adminUserId)
  if (!admin) return
  const channel = await loadChannel(p, payload.channelId)
  if (!channel) return

  const range =
    payload.from && payload.to
      ? {
          start: dayBounds(payload.from, channel.timezone)[0],
          end: dayBounds(payload.to, channel.timezone)[1],
        }
      : null
  const { lines, rows, truncated } = await collectCsv(
    loaderFor(p, payload.kind, payload.channelId, range),
    payload.kind,
    REPORT_EXPORT_MAX_ROWS,
  )

  const objectKey = await exportObjectKey(job.publicId)
  await p.storage.put(objectKey, lines.join("\n"), { contentType: "text/csv;charset=utf-8" })

  const data = {
    filename: filenameOf(payload.kind, payload),
    rows,
    truncated,
    scope: `channel ${channel.code}`,
    objectKey,
  }
  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "export_ready",
    salesChannelId: payload.channelId,
    lang: "en",
    recipient: admin.email,
    data,
  })
  statements.push(
    enqueueStatement(
      p.db,
      {
        kind: "event",
        event: REPORT_EXPORT_CLEANUP_EVENT,
        payload: { objectKey },
        availableAt: ctx.now + EXPORT_LINK_TTL_SECONDS * 1000,
        dedupeKey: `report:export:cleanup:${job.publicId}`,
      },
      ctx.now,
    ),
  )
  await p.atomic(statements)
}
