import type { Purge } from "@openmers/core"
import { type EdgeCacheStorage, edgeCacheKey, SEGMENT_PARAM } from "./edgeCache"

export type PurgeOutcome = { ok: boolean; error?: unknown }

export type PurgeOptions = {
  /** Cache purge REST API credentials; without both, tag purge is a no-op like the self-host adapter. */
  zoneId?: string
  apiToken?: string
  /** Local Cache API; a tag that is an absolute URL is also evicted here (`edgeCache.ts` key rules). */
  edge?: EdgeCacheStorage
  /** Injected for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch
  /** Logged, never thrown; defaults to `console.error`. */
  log?: (message: string, error: unknown) => void
  /** Tags per REST call; Cloudflare's documented maximum. */
  maxTagsPerRequest?: number
}

// Measured on the live API (Free plan, 2026-12-06): 100 tags per call are accepted, 101 are rejected
// (code 1101). Larger lists are split so a request never exceeds it.
const MAX_TAGS_PER_REQUEST = 100

const PURGE_URL = "https://api.cloudflare.com/client/v4/zones"

function isAbsoluteUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === "http:" || protocol === "https:"
  } catch {
    return false
  }
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Evicts one URL-shaped tag through the local Cache API, honouring the segment part of the key. */
async function forgetUrl(edge: EdgeCacheStorage, tag: string): Promise<void> {
  const parsed = new URL(tag)
  const segment = parsed.searchParams.get(SEGMENT_PARAM)
  const key = segment ? edgeCacheKey(tag, segment) : tag
  await edge.delete(new Request(key, { method: "GET" }))
}

/**
 * Purges by tag: URL-shaped tags go to the local Cache API (which deletes by key, not by tag), the rest
 * to the Cache purge REST API in chunks. Never throws — failures come back as `{ ok: false }` so a purge
 * problem cannot fail the write that triggered it.
 */
export async function purgeTags(
  tags: readonly string[],
  opts: PurgeOptions = {},
): Promise<PurgeOutcome> {
  const unique = [...new Set(tags.map((t) => t.trim()).filter((t) => t.length > 0))]
  if (unique.length === 0) return { ok: true }

  const log = opts.log ?? ((m, e) => console.error(m, e))
  const urls = unique.filter(isAbsoluteUrl)
  const named = unique.filter((t) => !isAbsoluteUrl(t))

  if (opts.edge) {
    for (const url of urls) {
      try {
        await forgetUrl(opts.edge, url)
      } catch (error) {
        log(`edge cache purge failed for ${url}`, error)
        return { ok: false, error }
      }
    }
  }

  if (named.length === 0) return { ok: true }
  if (!opts.zoneId || !opts.apiToken) return { ok: true }

  const doFetch = opts.fetch ?? fetch
  const size = opts.maxTagsPerRequest ?? MAX_TAGS_PER_REQUEST
  for (const group of chunk(named, size)) {
    try {
      const response = await doFetch(`${PURGE_URL}/${opts.zoneId}/purge_cache`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${opts.apiToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ tags: group }),
      })
      if (!response.ok) {
        const detail = await response.text().catch(() => "")
        throw new Error(`purge_cache ${response.status}: ${detail.slice(0, 200)}`)
      }
    } catch (error) {
      log("cache purge request failed", error)
      return { ok: false, error }
    }
  }
  return { ok: true }
}

/**
 * `Purge` port: `purgeTags` with every error swallowed and logged, so a request path only ever awaits a
 * resolved promise. The cache will self-heal on TTL even if a purge is lost.
 */
export function createPurge(opts: PurgeOptions = {}): Purge {
  return async (tags) => {
    await purgeTags(tags, opts)
  }
}
