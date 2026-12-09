export type MinOrderResult = { ok: true } | { ok: false; shortBy: number }

/** Minimum order total in minor units; `min` of 0 or null disables the rule. */
export function minOrderTotal(total: number, min: number | null): MinOrderResult {
  if (!min || total >= min) return { ok: true }
  return { ok: false, shortBy: min - total }
}
