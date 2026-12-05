/**
 * Structural DataTable columns that never move: selection stays on the left and row
 * actions stay on the right. Callers can pass their own list to pin more columns.
 */
export const PINNED_COLUMNS = ["select", "action"]

/**
 * Merges a stored order with the columns that actually exist. Unknown keys are dropped and
 * missing keys keep their natural position, so a stale order from the URL or storage can
 * never hide or reorder a column that the component does not know about.
 */
export function normalizeColumnOrder(
  columnIds: readonly string[],
  order: readonly string[],
): string[] {
  const known = new Set(columnIds)
  const used = new Set<string>()
  const merged: string[] = []
  for (const key of order) {
    if (!known.has(key) || used.has(key)) continue
    used.add(key)
    merged.push(key)
  }
  for (const key of columnIds) {
    if (used.has(key)) continue
    used.add(key)
    merged.push(key)
  }
  return merged
}

/** Absolute indexes of `order` that are free to move; pinned slots keep their index. */
function movableSlots(order: readonly string[], pinned: readonly string[]): number[] {
  const pinnedSet = new Set(pinned)
  const slots: number[] = []
  for (let index = 0; index < order.length; index += 1) {
    const key = order[index]
    if (key !== undefined && !pinnedSet.has(key)) slots.push(index)
  }
  return slots
}

/**
 * Moves `key` so that it ends up at the absolute index `toIndex`, matching `Array#splice`
 * semantics (the target index is the position in the returned array). Unknown keys and
 * pinned keys are ignored, other keys keep their relative order, and pinned columns stay at
 * their index. A target index inside a pinned run resolves to the nearest movable slot, and
 * out-of-range indexes are clamped.
 */
export function moveColumnKey(
  order: readonly string[],
  key: string,
  toIndex: number,
  pinned: readonly string[] = PINNED_COLUMNS,
): string[] {
  const next = [...order]
  const slots = movableSlots(order, pinned)
  if (slots.length === 0) return next
  const movable: string[] = []
  for (const slot of slots) {
    const value = order[slot]
    if (value !== undefined) movable.push(value)
  }
  const from = movable.indexOf(key)
  if (from === -1) return next
  const target = slots.filter((slot) => slot < toIndex).length
  const to = Math.min(Math.max(target, 0), movable.length - 1)
  if (to === from) return next
  movable.splice(from, 1)
  movable.splice(to, 0, key)
  slots.forEach((slot, index) => {
    const value = movable[index]
    if (value !== undefined) next[slot] = value
  })
  return next
}
