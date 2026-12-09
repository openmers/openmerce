export type RepDiscountResult = { ok: true; amount: number } | { ok: false; maxAmount: number }

/** Sales-rep discount in minor units, capped at `maxPercent` of the order subtotal (whole percent). */
export function applyRepDiscount(
  subtotal: number,
  requestedAmount: number,
  maxPercent: number,
): RepDiscountResult {
  const maxAmount = Math.floor((subtotal * maxPercent) / 100)
  if (requestedAmount < 0 || requestedAmount > maxAmount) return { ok: false, maxAmount }
  return { ok: true, amount: requestedAmount }
}
