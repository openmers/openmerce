import type { CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { startReportRebuild } from "../rebuild/rebuildEvent"
import { reportAuditActor } from "./auditActor"

export type RebuildReportsCtx = {
  platform: Platform
  channelId: number
  now: number
  actor: CtxActor
  requestId: string
}

/**
 * Admin report rebuild (05-ticaret/16-raporlama.md section 3): enqueues the first rebuild slice and
 * audits the request in one row carrying the request id. Rebuilding with no orders leaves the queue
 * untouched but is still audited.
 */
export async function rebuildReports(ctx: RebuildReportsCtx): Promise<void> {
  await startReportRebuild(ctx.platform, { channelId: ctx.channelId, now: ctx.now })

  const audit = auditStatement(
    ctx.platform.db,
    {
      actor: reportAuditActor(ctx.actor),
      action: "settings:write",
      entityType: "report_rebuild",
      entityPublicId: `report:${ctx.channelId}`,
      channelId: ctx.channelId,
      requestId: ctx.requestId,
      after: { scope: "all" },
    },
    ctx.now,
  )
  await ctx.platform.atomic([audit])
}
