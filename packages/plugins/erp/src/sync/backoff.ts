/** Retry delay in seconds: 30 s doubling up to one hour, plus jitter in [0, 25%) from `random()`. */
export function backoffSeconds(attempt: number, random: () => number): number {
  const base = Math.min(30 * 2 ** Math.max(0, attempt), 3600)
  return Math.round(base * (1 + random() * 0.25))
}
