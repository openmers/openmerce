export type AlertSeverity = "critical" | "warning" | "info"

/** Metric snapshot the evaluator reads; a missing metric never fires its rule. */
export type AlertMetrics = {
  checkoutErrorRate5m?: number
  outboxOldestPendingMinutes?: number
  outboxDeadCount?: number
  reconciliationMissedOrders?: number
  ambiguousRefundOrStockExceptions?: number
  missedScheduledRuns?: number
  overdueInvoiceOrders?: number
  backupLagMinutes?: number
  catalogP95OverTargetRatio10m?: number
}

export type AlertRule = {
  code: string
  metric: keyof AlertMetrics
  /** Fires when the metric is strictly greater than this value. */
  above: number
  severity: AlertSeverity
}

/** Default symptom rules and thresholds (observability doc, section 6). */
export const DEFAULT_ALERT_RULES: readonly AlertRule[] = [
  { code: "checkout_error_rate", metric: "checkoutErrorRate5m", above: 0.02, severity: "critical" },
  { code: "outbox_stuck", metric: "outboxOldestPendingMinutes", above: 15, severity: "critical" },
  { code: "outbox_dead", metric: "outboxDeadCount", above: 0, severity: "critical" },
  {
    code: "reconciliation_missed_order",
    metric: "reconciliationMissedOrders",
    above: 0,
    severity: "info",
  },
  {
    code: "ambiguous_refund_or_stock",
    metric: "ambiguousRefundOrStockExceptions",
    above: 0,
    severity: "critical",
  },
  { code: "scheduled_job_missed", metric: "missedScheduledRuns", above: 1, severity: "warning" },
  { code: "invoice_overdue", metric: "overdueInvoiceOrders", above: 0, severity: "warning" },
  { code: "backup_lag", metric: "backupLagMinutes", above: 5, severity: "warning" },
  {
    code: "catalog_p95_slow",
    metric: "catalogP95OverTargetRatio10m",
    above: 2,
    severity: "warning",
  },
]
