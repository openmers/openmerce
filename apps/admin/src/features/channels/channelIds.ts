/** Order-insensitive comparison: `setChannels` replaces the whole set. */
export function sameChannels(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false
  const set = new Set(right)
  return left.every((id) => set.has(id))
}
