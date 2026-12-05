import type { Cache } from "../../platform"

/** In-memory freshness of hot configuration (`05-onbellek`: 30 s). */
export const DEFAULT_HOT_TTL_MS = 30_000

export type HotCacheOptions<T> = {
  /** `platform.cache`: KV on Workers, in-memory LRU self-host. */
  cache: Cache
  /** Platform cache key; choose one per loader (`settings:global`, `channels`). */
  key: string
  /** Cheap version read (e.g. `settings_version`); a change invalidates both layers. */
  version: () => Promise<number>
  /** The single query on a full miss. */
  load: () => Promise<T>
  /** Injected clock (`Ctx.now`), so tests can fake it. */
  now: () => number
  /** Memory TTL; default `DEFAULT_HOT_TTL_MS`. */
  ttlMs?: number
}

export type HotCache<T> = {
  /** Memory → platform cache → one `load`; a fresh memory value costs no calls. */
  get(): Promise<T>
  /** Drops the memory copy (a version read decides on the next call). */
  invalidate(): void
}

type MemoryEntry<T> = { value: T; version: number; at: number }
type Stored<T> = { version: number; value: T }

/**
 * Hot configuration loader (`05-onbellek` §"Sıcak yapılandırma"): the first layer is memory, the
 * second the platform cache (KV), the last the single query. A version change invalidates the memory
 * and KV entries, so a stale copy cannot win. Concurrent misses share one `load`.
 *
 * The cache is not a source of truth: a failing KV read/write falls through to `load` instead of
 * failing the request. `now` is injected so the TTL is testable.
 */
export function createHotCache<T>(opts: HotCacheOptions<T>): HotCache<T> {
  const ttlMs = opts.ttlMs ?? DEFAULT_HOT_TTL_MS
  if (!opts.key.trim()) throw new RangeError("hot cache key cannot be empty")
  if (!(ttlMs > 0)) throw new RangeError("hot cache ttlMs must be positive")

  let memory: MemoryEntry<T> | undefined
  let pending: Promise<T> | undefined

  async function writeMemory(value: T, version: number): Promise<void> {
    memory = { value, version, at: opts.now() }
    try {
      await opts.cache.set(opts.key, { version, value } satisfies Stored<T>, {
        ttlSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
      })
    } catch {
      // cache is not a source of truth
    }
  }

  async function refresh(now: number): Promise<T> {
    const version = await opts.version()
    if (memory && memory.version === version) {
      memory = { ...memory, at: now }
      return memory.value
    }
    let cached: Stored<T> | undefined
    try {
      cached = await opts.cache.get<Stored<T>>(opts.key)
    } catch {
      cached = undefined
    }
    if (cached?.version === version) {
      memory = { value: cached.value, version, at: now }
      return cached.value
    }
    const value = await opts.load()
    await writeMemory(value, version)
    return value
  }

  return {
    get() {
      const now = opts.now()
      if (memory && now - memory.at < ttlMs) return Promise.resolve(memory.value)
      // Concurrent misses (one request per layer) share the same read.
      pending ??= refresh(now).finally(() => {
        pending = undefined
      })
      return pending
    },
    invalidate() {
      memory = undefined
    },
  }
}
