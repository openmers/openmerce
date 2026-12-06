import type { Context, Next } from "hono"
import type { AppEnv } from "../http/env"
import { type EdgeCache, isSharedCacheable } from "../platform/cloudflare/edgeCache"
import { anonymousSegment, responseCacheHeaders } from "./cacheHeaders"

export type EdgeCacheOptions = {
  /** Segment-aware adapter over the runtime Cache API (`createEdgeCache(caches.default)`). */
  cache: EdgeCache
  /** Request lifetime (`ctx.waitUntil`); a store never delays the response. */
  waitUntil: (promise: Promise<unknown>) => void
}

/**
 * Edge HTTP cache (`05-onbellek` §"Segment anahtarı", roadmap item 9): only an anonymous GET with a
 * resolved segment may read or write a shared entry. The key is the full request URL (so `Host` is part
 * of it) plus the segment. Runs before `cacheHeaders` so the header middleware has already classified a
 * miss's response by the time this middleware decides whether it may be stored.
 */
export function edgeCache(opts: EdgeCacheOptions) {
  return async (c: Context<AppEnv>, next: Next): Promise<void> => {
    if (c.req.method.toUpperCase() !== "GET") return next()
    const segment = anonymousSegment(c)
    if (!segment) return next()

    const url = c.req.url
    const hit = await opts.cache.match(url, segment)
    if (hit) {
      // Cache API responses have immutable headers; rebuild so the marker can be added.
      const headers = new Headers(hit.headers)
      headers.set("x-om-edge", "hit")
      // The edge rewrites `max-age` on a stored copy (measured: 14400 s), which would let a browser keep
      // a purged entry for hours; restore the policy's own `Cache-Control` for the client.
      const policy = responseCacheHeaders({ method: "GET", path: c.req.path, segment })
      headers.set("cache-control", policy["Cache-Control"])
      c.res = new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers })
      return
    }

    await next()
    // `isSharedCacheable` also rejects Set-Cookie, `private`, `no-store` and non-200 responses.
    if (!isSharedCacheable(c.res)) return
    opts.waitUntil(opts.cache.put(url, segment, c.res.clone()))
    c.res.headers.set("x-om-edge", "miss")
  }
}
