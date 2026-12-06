import type { RateLimit } from "@openmers/core"
import type { RateLimitBinding } from "./bindings"

export type RateLimitOptions = {
  /** Seconds reported in `Retry-After` when the limiter refuses; the binding does not say. */
  windowSeconds?: number
  /** Logged, never thrown; defaults to `console.error`. */
  log?: (message: string, error: unknown) => void
}

const DEFAULT_WINDOW_SECONDS = 60

/**
 * `RateLimit` port over the Workers Rate Limiting binding (`01-platform-arayuzu` §"rateLimit"), with the
 * same fail-open contract as the Node adapter: a missing binding or a thrown error lets the request
 * through and is logged. Limiting is a protection layer, not a correctness condition. Retry-after is a
 * fixed window guess because the binding returns only `{ success }`.
 */
export function createRateLimit(
  binding: RateLimitBinding | undefined,
  opts: RateLimitOptions = {},
): RateLimit {
  const log = opts.log ?? ((m, e) => console.error(m, e))
  const retryAfter = opts.windowSeconds ?? DEFAULT_WINDOW_SECONDS

  return async (key) => {
    if (!binding) return { ok: true }
    try {
      const { success } = await binding.limit({ key })
      return success ? { ok: true } : { ok: false, retryAfter }
    } catch (error) {
      log("rate limit binding failed; passing the request", error)
      return { ok: true }
    }
  }
}
