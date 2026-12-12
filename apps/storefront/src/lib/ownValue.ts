/** Own-key lookup for maps keyed by URL input, so `?error=constructor` never hits `Object.prototype`. */
export function ownValue<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}
