export type CartLineQty = { variantId: number; quantity: number }

/**
 * Merges a guest cart into the signed-in cart: same variant quantities add up, capped at
 * `maxPerLine`. The result keeps the user's line order, then new guest lines.
 */
export function mergeCarts(
  user: readonly CartLineQty[],
  guest: readonly CartLineQty[],
  maxPerLine: number,
): CartLineQty[] {
  const merged = new Map<number, number>()
  for (const line of [...user, ...guest]) {
    merged.set(line.variantId, (merged.get(line.variantId) ?? 0) + line.quantity)
  }
  return [...merged].map(([variantId, quantity]) => ({
    variantId,
    quantity: Math.min(quantity, maxPerLine),
  }))
}
