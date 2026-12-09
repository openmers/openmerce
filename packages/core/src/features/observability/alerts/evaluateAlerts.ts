import { type AlertMetrics, type AlertRule, type AlertSeverity, DEFAULT_ALERT_RULES } from "./rules"

export type FiredAlert = { code: string; severity: AlertSeverity; value: number; threshold: number }

/** Pure: the rules whose metric is present and strictly above its threshold. */
export function evaluateAlerts(
  metrics: AlertMetrics,
  rules: readonly AlertRule[] = DEFAULT_ALERT_RULES,
): FiredAlert[] {
  const fired: FiredAlert[] = []
  for (const rule of rules) {
    const value = metrics[rule.metric]
    if (typeof value === "number" && Number.isFinite(value) && value > rule.above) {
      fired.push({ code: rule.code, severity: rule.severity, value, threshold: rule.above })
    }
  }
  return fired
}
