export type QtyRule = { min?: number; step?: number; max?: number }
export type QtyResult =
  | { ok: true }
  | { ok: false; code: "BELOW_MIN" | "ABOVE_MAX" | "NOT_MULTIPLE" }

/** Quantity rule for one variant: minimum, multiple-of step (counted from 0) and maximum. */
export function qtyRules(quantity: number, rule: QtyRule): QtyResult {
  if (rule.min !== undefined && quantity < rule.min) return { ok: false, code: "BELOW_MIN" }
  if (rule.max !== undefined && quantity > rule.max) return { ok: false, code: "ABOVE_MAX" }
  if (rule.step !== undefined && rule.step > 1 && quantity % rule.step !== 0) {
    return { ok: false, code: "NOT_MULTIPLE" }
  }
  return { ok: true }
}
