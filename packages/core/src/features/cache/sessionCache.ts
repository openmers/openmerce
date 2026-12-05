import type { Cache } from "../../platform"

/** Session entries are short lived: sign-out/password/role changes delete them explicitly. */
export const DEFAULT_SESSION_TTL_SECONDS = 60

export const SESSION_CACHE_PREFIX = "om:session:"

export type SessionCacheOptions = {
  /** `platform.cache`: KV on Workers, in-memory LRU self-host. */
  cache: Cache
  /** Entry TTL; default `DEFAULT_SESSION_TTL_SECONDS`. */
  ttlSeconds?: number
  /** Key namespace; default `SESSION_CACHE_PREFIX`. */
  prefix?: string
}

export type SessionCache<T> = {
  /** `undefined` on a miss or expiry; the caller then reads the database once. */
  get(key: string): Promise<T | undefined>
  set(key: string, value: T): Promise<void>
  /** Sign-out, password or role change: the next request misses the cache. */
  delete(key: string): Promise<void>
}

/**
 * Session cache against the platform cache port (`05-onbellek` §"Oturum önbelleği"). Version
 * comparison is `validateSession`'s job (item 12.5), not this adapter's: it only maps session keys
 * to namespaced cache entries and applies the short TTL.
 */
export function createSessionCache<T>(opts: SessionCacheOptions): SessionCache<T> {
  const ttlSeconds = opts.ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS
  const prefix = opts.prefix ?? SESSION_CACHE_PREFIX
  if (!(ttlSeconds > 0)) throw new RangeError("session cache ttlSeconds must be positive")

  function cacheKey(key: string): string {
    const trimmed = key.trim()
    if (!trimmed) throw new RangeError("session cache key cannot be empty")
    return `${prefix}${trimmed}`
  }

  return {
    async get(key) {
      return await opts.cache.get<T>(cacheKey(key))
    },
    async set(key, value) {
      await opts.cache.set(cacheKey(key), value, { ttlSeconds })
    },
    async delete(key) {
      await opts.cache.delete(cacheKey(key))
    },
  }
}
