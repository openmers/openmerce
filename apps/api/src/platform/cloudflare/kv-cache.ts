import type { Cache } from "@openmers/core"
import type { KvBinding } from "./bindings"

export type KvCacheOptions = {
  /** Default TTL; KV rejects values below 60 seconds, so anything smaller is raised to the floor. */
  ttlSeconds?: number
  /** Cache errors are logged and treated as a miss; defaults to `console.error`. */
  log?: (message: string, error: unknown) => void
}

// shortcut: KV's documented minimum `expirationTtl` is 60 seconds; the floor is UNVERIFIED against the
// live binding here and is applied so a shorter TTL never turns into a rejected write.
const MIN_TTL_SECONDS = 60
const DEFAULT_TTL_SECONDS = 60

/**
 * `Cache` over Cloudflare KV plus a request-lifetime `Map` (`01-platform-arayuzu` §"cache").
 *
 * KV is **eventually consistent** across locations (writes can take up to about a minute to be visible
 * everywhere), so it must never hold anything correctness-critical: sessions, permissions, stock, prices
 * and job state are read from D1. A miss falls through to the database, and a KV error is a miss, not a
 * failure. Call this once per request — the `Map` is created inside the call and is never module-global,
 * because a Worker isolate serves many requests.
 */
export function createKvCache(kv: KvBinding | undefined, opts: KvCacheOptions = {}): Cache {
  const memory = new Map<string, unknown>()
  const log = opts.log ?? ((m, e) => console.error(m, e))
  const defaultTtl = Math.max(MIN_TTL_SECONDS, opts.ttlSeconds ?? DEFAULT_TTL_SECONDS)

  return {
    async get<T>(key: string): Promise<T | undefined> {
      if (memory.has(key)) return memory.get(key) as T
      if (!kv) return undefined
      try {
        const raw = await kv.get(key, "text")
        if (raw === null) return undefined
        const value = JSON.parse(raw) as T
        memory.set(key, value)
        return value
      } catch (error) {
        log("kv cache read failed", error)
        return undefined
      }
    },
    async set<T>(key: string, value: T, o?: { ttlSeconds?: number }): Promise<void> {
      memory.set(key, value)
      if (!kv) return
      try {
        const ttlSeconds = Math.max(MIN_TTL_SECONDS, o?.ttlSeconds ?? defaultTtl)
        await kv.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds })
      } catch (error) {
        log("kv cache write failed", error)
      }
    },
    async delete(key: string): Promise<void> {
      memory.delete(key)
      if (!kv) return
      try {
        await kv.delete(key)
      } catch (error) {
        log("kv cache delete failed", error)
      }
    },
  }
}
