/** Sensitive admin actions require a verification no older than this (`08-kimlik-dogrulama`). */
export const DEFAULT_REAUTH_WINDOW_MS = 10 * 60 * 1000

/**
 * Pure: was the admin last verified inside the window? `lastAuthAt` is epoch ms; `null`/`undefined`
 * (never verified) and a timestamp in the future (clock skew) count as not recent. `now` and
 * `windowMs` are injected, so the decision is testable without faking global time.
 */
export function isRecentlyAuthenticated(
  lastAuthAt: number | null | undefined,
  now: number,
  windowMs: number = DEFAULT_REAUTH_WINDOW_MS,
): boolean {
  if (!Number.isInteger(now)) throw new RangeError(`invalid now: ${String(now)}`)
  if (!(Number.isInteger(windowMs) && windowMs > 0)) {
    throw new RangeError(`invalid windowMs: ${String(windowMs)}`)
  }
  if (lastAuthAt === null || lastAuthAt === undefined) return false
  if (!Number.isInteger(lastAuthAt))
    throw new RangeError(`invalid lastAuthAt: ${String(lastAuthAt)}`)
  const age = now - lastAuthAt
  return age >= 0 && age <= windowMs
}
