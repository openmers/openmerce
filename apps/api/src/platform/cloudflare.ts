import type { Entitlements, Platform, Storage } from "@openmers/core"
import { selfHostEntitlements } from "@openmers/core"
import { d1Atomic, d1Batch } from "./cloudflare/atomic"
import type {
  D1Binding,
  KvBinding,
  QueueBinding,
  R2Bucket,
  RateLimitBinding,
  WaitUntil,
} from "./cloudflare/bindings"
import { createD1 } from "./cloudflare/d1"
import type { EdgeCacheStorage } from "./cloudflare/edgeCache"
import { createKvCache } from "./cloudflare/kv-cache"
import { createPurge } from "./cloudflare/purge"
import { createEnqueue } from "./cloudflare/queue"
import { createRateLimit } from "./cloudflare/rate-limit"

/** The subset of the Worker environment this adapter reads; unbound optional services degrade. */
export type CloudflareEnv = {
  /** D1 primary database; required. */
  DB?: D1Binding
  /** KV namespace behind `cache`; without it the cache is request-scoped memory only. */
  KV?: KvBinding
  /** R2 bucket behind `storage`; without it every storage call fails loudly. */
  MEDIA?: R2Bucket
  /** Queues producer behind `enqueue`; without it `waitUntil` nudges the consumer. */
  JOBS?: QueueBinding
  /** Rate Limiting binding behind `rateLimit`; without it every request passes. */
  RATE_LIMITER?: RateLimitBinding
  /** Cache purge REST API credentials; without both, tag purge is a no-op. */
  CF_ZONE_ID?: string
  CF_API_TOKEN?: string
}

export type CloudflarePlatformOptions = {
  /** Bookmark carried in from the previous request (D1 Sessions API). */
  bookmark?: string
  /** `ctx.waitUntil`; needed for the queue-less enqueue fallback. */
  waitUntil?: WaitUntil
  /** Consumer tick for the `waitUntil` fallback (one outbox batch). */
  run?: () => Promise<void>
  /** R2 (`r2Storage(env.MEDIA)`) or another driver; without one every storage call fails loudly. */
  storage?: Storage
  /** Local Cache API handle for URL-shaped purge tags. */
  edge?: EdgeCacheStorage
  /** Without a KEK the vault is dormant (item 11). */
  kek?: string
  cacheTtlSeconds?: number
  rateLimitWindowSeconds?: number
  /** Shared logger for adapters that swallow errors; defaults to `console.error`. */
  log?: (message: string, error: unknown) => void
  /** Injected for tests (purge REST call); defaults to the global `fetch`. */
  fetch?: typeof fetch
  /** Self-host default for now; the paid control plane replaces it in the private repo. */
  entitlements?: Entitlements
}

export type CloudflarePlatform = Platform & {
  /** Bookmark observed by the read session; pass it to the next request's `bookmark` option. */
  collectBookmark(): string | undefined
}

/** Every storage call fails loudly instead of silently dropping an upload. */
function missingStorage(): Storage {
  const fail = (): never => {
    throw new Error(
      "no storage driver configured for Cloudflare: pass `storage` (r2Storage(env.MEDIA) or an S3 driver)",
    )
  }
  const failAsync = async (): Promise<never> => fail()
  return {
    put: failAsync,
    get: failAsync,
    delete: failAsync,
    head: failAsync,
    url: fail,
    signedUrl: failAsync,
  }
}

/**
 * Assembles the Cloudflare `Platform` (`01-platform-arayuzu` §10) from Worker bindings: D1 primary +
 * read session, `batch()`-based `atomic`, KV cache, Cache purge API, Queues or `waitUntil`, rate limit.
 * `env` is read here and nowhere else; the returned object is request-scoped.
 */
export function createCloudflarePlatform(
  env: CloudflareEnv,
  opts: CloudflarePlatformOptions = {},
): CloudflarePlatform {
  if (!env.DB) throw new Error("Cloudflare platform requires the D1 binding `DB`")
  const log = opts.log ?? ((m, e) => console.error(m, e))
  const d1 = createD1(env.DB, { bookmark: opts.bookmark })

  return {
    db: d1.db,
    readDb: d1.readDb,
    atomic: d1Atomic(env.DB),
    batch: d1Batch(env.DB),
    storage: opts.storage ?? missingStorage(),
    cache: createKvCache(env.KV, { ttlSeconds: opts.cacheTtlSeconds, log }),
    purge: createPurge({
      zoneId: env.CF_ZONE_ID,
      apiToken: env.CF_API_TOKEN,
      edge: opts.edge,
      fetch: opts.fetch,
      log,
    }),
    enqueue: createEnqueue({
      queue: env.JOBS,
      waitUntil: opts.waitUntil,
      run: opts.run,
      log,
    }),
    rateLimit: createRateLimit(env.RATE_LIMITER, {
      windowSeconds: opts.rateLimitWindowSeconds,
      log,
    }),
    entitlements: opts.entitlements ?? selfHostEntitlements,
    secrets: { kek: opts.kek },
    collectBookmark: d1.collectBookmark,
  }
}
