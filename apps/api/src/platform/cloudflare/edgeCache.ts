/**
 * Edge HTTP cache adapter (`05-onbellek.md` §"Segment anahtarı"): the Workers Cache API, keyed by URL +
 * segment so two price-list segments never share a copy. Self-host builds no edge cache; it relies on the
 * response headers and the reverse proxy (Caddy/nginx) instead, so nothing here needs the Workers runtime.
 *
 * Pure parts (`edgeCacheKey`, `isSharedCacheable`) are unit-tested with a fake Cache API.
 */

/** The subset of the Workers `caches.default` surface this adapter uses (structural, no Workers types). */
export type EdgeCacheStorage = {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
  delete(request: Request): Promise<boolean>
}

export type EdgeCache = {
  /** Cache key: the URL with the segment query parameter; throws on an empty segment. */
  key(url: string, segment: string): string
  /** `undefined` on a miss, an empty segment or a malformed URL. */
  match(url: string, segment: string): Promise<Response | undefined>
  /** Stores a public response; `false` when it must not be shared (already consumed otherwise). */
  put(url: string, segment: string, response: Response): Promise<boolean>
  forget(url: string, segment: string): Promise<boolean>
}

/** Query parameter carrying the segment inside the cache key; never forwarded to the origin. */
export const SEGMENT_PARAM = "om_segment"

function normalizedSegment(segment: string): string {
  const trimmed = segment.trim()
  if (trimmed.length === 0) throw new RangeError("segment cannot be empty")
  return trimmed
}

/**
 * Stable key: existing segment parameters are replaced so a caller-supplied value cannot alias another
 * segment, and the fragment is never part of an HTTP cache key.
 */
export function edgeCacheKey(url: string, segment: string): string {
  const parsed = new URL(url)
  const key = normalizedSegment(segment)
  parsed.searchParams.delete(SEGMENT_PARAM)
  parsed.hash = ""
  parsed.searchParams.set(SEGMENT_PARAM, key)
  return parsed.toString()
}

/** `s-maxage` wins over `max-age`; either must be positive. */
function sharedTtlSeconds(directives: readonly string[]): number {
  const directive = (name: string): string | undefined =>
    directives.find((value) => value === name || value.startsWith(`${name}=`))
  const shared = directive("s-maxage") ?? directive("max-age")
  if (!shared) return 0
  const value = Number(shared.slice(shared.indexOf("=") + 1))
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Only a `200` with an explicit `public` lifetime may enter the shared edge cache. `Set-Cookie`,
 * `private` and `no-store` always win (`07-istemciler`/session safety, same rule as the API middleware).
 */
export function isSharedCacheable(response: Response): boolean {
  if (response.status !== 200) return false
  if (response.headers.has("set-cookie")) return false
  const directives = (response.headers.get("cache-control") ?? "")
    .toLowerCase()
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  if (!directives.includes("public")) return false
  if (directives.some((part) => part === "private" || part.startsWith("private="))) return false
  if (directives.includes("no-store")) return false
  return sharedTtlSeconds(directives) > 0
}

function cacheRequest(url: string, segment: string): Request {
  return new Request(edgeCacheKey(url, segment), { method: "GET" })
}

/** Wraps a Workers Cache API instance (`caches.default`) in the segment-aware adapter. */
export function createEdgeCache(storage: EdgeCacheStorage): EdgeCache {
  return {
    key: edgeCacheKey,
    async match(url, segment) {
      if (segment.trim().length === 0) return undefined
      try {
        return await storage.match(cacheRequest(url, segment))
      } catch {
        return undefined
      }
    },
    async put(url, segment, response) {
      if (segment.trim().length === 0) return false
      if (!isSharedCacheable(response)) return false
      try {
        // Clone first: `cache.put` consumes the body the caller is about to send.
        await storage.put(cacheRequest(url, segment), response.clone())
        return true
      } catch {
        return false
      }
    },
    async forget(url, segment) {
      if (segment.trim().length === 0) return false
      try {
        return await storage.delete(cacheRequest(url, segment))
      } catch {
        return false
      }
    },
  }
}

/** Self-host: headers go to the reverse proxy, so every lookup misses and every store is dropped. */
export const NO_EDGE_CACHE: EdgeCache = {
  key: edgeCacheKey,
  match: async () => undefined,
  put: async () => false,
  forget: async () => false,
}
