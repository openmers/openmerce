import {
  type AuditArchive,
  archiveExpiredAudit,
  DEFAULT_AUDIT_RETENTION_DAYS,
  retainExpiredAudit,
  sealAuditLog,
  writeAnchor,
} from "../features/audit"
import { notifyBackInStock } from "../features/backInStock"
import { purgeExpiredCarts, remindAbandonedCarts } from "../features/cart"
import { reconcileJob, sweepExpired } from "../features/checkout"
import { retentionSweep } from "../features/customers/deletion/retentionSweep"
import { autoCompleteDelivered } from "../features/fulfillment/jobs/autoCompleteDelivered"
import { purgeExpired } from "../features/idempotency"
import { sweepCartUploads, sweepPending } from "../features/media"
import { DEAD_MAN_SWITCH_TASK, runDeadManSwitch } from "../features/observability"
import { purgeSent, requeueStuck } from "../features/outbox"
import { OUTBOX_LIMITS, type OutboxLimits } from "../features/outbox/types"
import type { PaymentRegistry } from "../features/payments"
import { expirePriceLists } from "../features/pricing"
import { verifyRecentDays } from "../features/reports"
import { claimRun } from "../features/scheduled"
import { finishRun } from "../features/scheduled/queries/finishRun"
import { getSettings, resolveSetting } from "../features/settings"
import type { Platform } from "../platform"

/** 04-olaylar-isler-outbox "5 min sweep": the period key is also 5 minutes. */
export const MAINTENANCE_PERIOD_MS = 300_000

/** Daily report verification claims one run per UTC day, independent of the 5-min sweep period. */
const DAY_MS = 86_400_000

export const MAINTENANCE_TASKS = {
  requeueStuck: "outbox.requeue_stuck",
  purgeSent: "outbox.purge_sent",
  purgeIdempotency: "idempotency.purge_expired",
  sweepPendingMedia: "media.sweep_pending",
  sweepCartUploads: "media.sweep_cart_uploads",
  purgeExpiredCarts: "carts.purge_expired",
  remindAbandonedCarts: "carts.remind_abandoned",
  notifyBackInStock: "back_in_stock.notify",
  expirePriceLists: "pricing.expire_lists",
  sealAudit: "audit.seal",
  archiveAudit: "audit.archive",
  retainAudit: "audit.retain",
  verifyReports: "reports.verify",
  retentionSweep: "customers.retention_sweep",
  autoCompleteDelivered: "orders.auto_complete_delivered",
  deadManSwitch: DEAD_MAN_SWITCH_TASK,
} as const

/** Checkout jobs (05-sepet §4, §6); they run only when a payment registry is given. */
export const CHECKOUT_TASKS = {
  sweepExpired: "checkout.sweep_expired",
  reconcile: "checkout.reconcile",
} as const

export type MaintenanceTaskResult = {
  /** `false` = the period was already claimed by another trigger; the job did not run. */
  ran: boolean
  affected: number
  error?: string
}

export type MaintenanceResult = {
  period: number
  tasks: Record<keyof typeof MAINTENANCE_TASKS, MaintenanceTaskResult> &
    Partial<Record<keyof typeof CHECKOUT_TASKS, MaintenanceTaskResult>>
}

export type RunMaintenanceOnceInput = {
  now: number
  periodMs?: number
  limits?: OutboxLimits
  /** Installed payment methods; enables the manual-method sweep and reconciliation. */
  payments?: Pick<PaymentRegistry, "all">
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Sweep jobs: requeue stuck `sending` rows, delete old `sent` rows, delete expired
 * idempotency keys, stale uploads, abandoned cart images and unbought expired carts; seal the
 * audit chain, write the
 * daily anchor, archive sealed rows older than `audit.retention_days` and prune only what the
 * archives proved; with a payment registry also the manual-method checkout sweep and
 * reconciliation. Each job runs **once per period** via `claimRun`; even if two
 * consumers trigger at the same time only one takes the row. One job's failure does not stop the others.
 */
export async function runMaintenanceOnce(
  platform: Platform,
  input: RunMaintenanceOnceInput,
): Promise<MaintenanceResult> {
  const periodMs = input.periodMs ?? MAINTENANCE_PERIOD_MS
  const period = Math.floor(input.now / periodMs) * periodMs
  const limits = input.limits ?? OUTBOX_LIMITS

  const run = async (
    task: string,
    work: () => Promise<number>,
    taskPeriod = period,
  ): Promise<MaintenanceTaskResult> => {
    // A failing claim or finish write must not reject the whole tick and skip the later jobs.
    let claimed: boolean
    try {
      claimed = await claimRun(platform, { task, period: taskPeriod, now: input.now })
    } catch (error) {
      return { ran: false, affected: 0, error: describeError(error) }
    }
    if (!claimed) return { ran: false, affected: 0 }
    let result: MaintenanceTaskResult
    try {
      result = { ran: true, affected: await work() }
    } catch (error) {
      result = { ran: true, affected: 0, error: describeError(error) }
    }
    try {
      await finishRun(platform, {
        task,
        period: taskPeriod,
        now: input.now,
        status: result.error === undefined ? "done" : "failed",
        error: result.error,
      })
    } catch {
      // The run row stays `running`; the job's own outcome is still reported.
    }
    return result
  }

  const requeue = await run(MAINTENANCE_TASKS.requeueStuck, () =>
    requeueStuck(platform, { now: input.now, limits }),
  )
  const sent = await run(MAINTENANCE_TASKS.purgeSent, () =>
    purgeSent(platform, { now: input.now, limits }),
  )
  const idempotency = await run(MAINTENANCE_TASKS.purgeIdempotency, () =>
    purgeExpired(platform, input.now),
  )
  // Chain first, anchor second: the daily anchor must point at a sealed tail. The KEK comes from the
  // platform (audit does not read the vault); without it the anchor is skipped in demo mode.
  const seal = await run(MAINTENANCE_TASKS.sealAudit, async () => {
    const { sealed } = await sealAuditLog(platform)
    await writeAnchor({ db: platform.db, secrets: { kek: platform.secrets.kek } }, input.now)
    return sealed
  })

  // Archive then retention: the delete step receives only the archives this run produced (and
  // re-read); a failed archive leaves `archives` empty, so retention deletes nothing.
  let archives: AuditArchive[] = []
  const archive = await run(MAINTENANCE_TASKS.archiveAudit, async () => {
    const settings = await getSettings(platform.db, [{ scope: "global", scopeId: 0 }])
    const days = resolveSetting("audit.retention_days", settings, null)
    const retentionDays = typeof days === "number" ? days : DEFAULT_AUDIT_RETENTION_DAYS
    archives = await archiveExpiredAudit(platform, { now: input.now, retentionDays })
    return archives.length
  })
  const retain = await run(MAINTENANCE_TASKS.retainAudit, async () => {
    if (archive.error !== undefined) throw new Error(`archive failed: ${archive.error}`)
    const result = await retainExpiredAudit(platform, { archives })
    return result.deleted
  })

  const media = { platform, now: input.now }
  // Reports verify once per UTC day: "did the stored summary match a rebuild?"; the result is the
  // number of (channel, day) pairs that differed and were repaired.
  const reports = await run(
    MAINTENANCE_TASKS.verifyReports,
    () => verifyRecentDays(platform, { now: input.now }),
    Math.floor(input.now / DAY_MS) * DAY_MS,
  )
  // Deletion requests past their 10-day wait are anonymized once per UTC day.
  const retention = await run(
    MAINTENANCE_TASKS.retentionSweep,
    () => retentionSweep(platform, { now: input.now }),
    Math.floor(input.now / DAY_MS) * DAY_MS,
  )
  // Delivered orders move to `completed` after the channel's return window, through the normal
  // transition (event row and audit).
  const autoComplete = await run(MAINTENANCE_TASKS.autoCompleteDelivered, () =>
    autoCompleteDelivered(platform, { now: input.now }),
  )
  const tasks: MaintenanceResult["tasks"] = {
    requeueStuck: requeue,
    purgeSent: sent,
    purgeIdempotency: idempotency,
    sealAudit: seal,
    archiveAudit: archive,
    retainAudit: retain,
    verifyReports: reports,
    retentionSweep: retention,
    autoCompleteDelivered: autoComplete,
    sweepPendingMedia: await run(MAINTENANCE_TASKS.sweepPendingMedia, () => sweepPending(media)),
    sweepCartUploads: await run(MAINTENANCE_TASKS.sweepCartUploads, () => sweepCartUploads(media)),
    purgeExpiredCarts: await run(MAINTENANCE_TASKS.purgeExpiredCarts, () =>
      purgeExpiredCarts(platform, { now: input.now }),
    ),
    remindAbandonedCarts: await run(MAINTENANCE_TASKS.remindAbandonedCarts, () =>
      remindAbandonedCarts(platform, { now: input.now }),
    ),
    notifyBackInStock: await run(MAINTENANCE_TASKS.notifyBackInStock, () =>
      notifyBackInStock(platform, { now: input.now }),
    ),
    expirePriceLists: await run(MAINTENANCE_TASKS.expirePriceLists, async () => {
      const result = await expirePriceLists({ platform, now: input.now })
      return result.expired
    }),
    deadManSwitch: await run(MAINTENANCE_TASKS.deadManSwitch, async () => {
      const result = await runDeadManSwitch(platform, { now: input.now })
      return result.pinged ? 1 : 0
    }),
  }
  const { payments } = input
  if (payments) {
    const ctx = { platform, now: input.now }
    const manual = payments
      .all()
      .filter((m) => m.handler.kind === "manual" && !m.handler.settleOnConfirm)
      .map((m) => m.id)
    tasks.sweepExpired = await run(CHECKOUT_TASKS.sweepExpired, () =>
      sweepExpired(ctx, { methodIds: manual }),
    )
    tasks.reconcile = await run(CHECKOUT_TASKS.reconcile, async () => {
      const r = await reconcileJob(ctx, { payments })
      return r.changed + r.refunds
    })
  }
  return { period, tasks }
}
