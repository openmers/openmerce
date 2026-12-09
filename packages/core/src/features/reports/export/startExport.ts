import type { CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import { reportAuditActor } from "../admin/auditActor"
import { validateRange } from "../admin/range"
import { REPORT_EXPORT_EVENT } from "./events"
import {
  EXPORT_PERMISSION,
  type ExportKind,
  isExportKind,
  RANGE_KINDS,
  ReportExportError,
} from "./types"

export type ReportExportInput = { kind: ExportKind; from?: string; to?: string }

export type ReportExportCtx = {
  platform: Platform
  channelId: number
  now: number
  actor: CtxActor
  requestId: string
  /** `Boolean(context.notify?.email)`; the delivery consumer owns the provider. */
  hasEmailProvider: boolean
  /** The request actor's permissions in the request channel. */
  permissions: ReadonlySet<string>
}

/** A signed link is the only way out, so storage must be able to presign before any work starts. */
async function assertSignedLinks(ctx: ReportExportCtx): Promise<void> {
  try {
    await ctx.platform.storage.signedUrl("private/exports/probe.csv", {
      method: "GET",
      expiresIn: 60,
      now: ctx.now,
    })
  } catch {
    throw new ReportExportError(
      "EXPORT_UNAVAILABLE",
      "export needs signed download links; configure storage with S3/R2 signed URL support",
    )
  }
}

/**
 * Queue a CSV export (05-ticaret/16-raporlama.md section 5): no file is produced in the request.
 * The job reads with a keyset cursor, writes `private/exports/...` and the link arrives by e-mail only
 * to the requesting admin. Missing permissions or configuration fail before anything is queued.
 */
export async function startReportExport(
  ctx: ReportExportCtx,
  input: ReportExportInput,
): Promise<void> {
  if (!isExportKind(input.kind)) {
    throw new ReportExportError("EXPORT_BAD_REQUEST", "unknown export kind")
  }
  const permission = EXPORT_PERMISSION[input.kind]
  if (!ctx.permissions.has(permission)) {
    throw new ReportExportError("EXPORT_FORBIDDEN", `missing permission ${permission}`)
  }
  if (!ctx.hasEmailProvider) {
    throw new ReportExportError(
      "EXPORT_UNAVAILABLE",
      "export e-mails need a configured e-mail provider (OPENMERS_SMTP_URL, OPENMERS_EMAIL_FROM)",
    )
  }
  await assertSignedLinks(ctx)

  let from: string | undefined
  let to: string | undefined
  if (RANGE_KINDS.has(input.kind)) {
    if (typeof input.from !== "string" || typeof input.to !== "string") {
      throw new ReportExportError("EXPORT_BAD_REQUEST", "from and to are required for this export")
    }
    // A reversed, impossible or over-long range is a 400 from `validateRange`.
    const range = validateRange({ from: input.from, to: input.to })
    from = range.from
    to = range.to
  }

  const actor = reportAuditActor(ctx.actor)
  if (actor.type !== "admin" || actor.id === undefined) {
    throw new ReportExportError("EXPORT_FORBIDDEN", "export must be requested by an admin")
  }

  const enqueue = enqueueStatement(
    ctx.platform.db,
    {
      kind: "event",
      event: REPORT_EXPORT_EVENT,
      payload: {
        kind: input.kind,
        channelId: ctx.channelId,
        from,
        to,
        adminUserId: actor.id,
      },
      requestId: ctx.requestId,
    },
    ctx.now,
  )
  const audit = auditStatement(
    ctx.platform.db,
    {
      actor,
      action: "reports:export",
      entityType: "report_export",
      entityPublicId: `report:${ctx.channelId}:${input.kind}`,
      channelId: ctx.channelId,
      requestId: ctx.requestId,
      after: { kind: input.kind, from: from ?? null, to: to ?? null },
    },
    ctx.now,
  )
  await ctx.platform.atomic([enqueue, audit])
}
