import type { CachePolicy, CacheTagParams } from "./policy"

/** Every response that is not on the allow-list, and every unresolved segment. */
export const PRIVATE_NO_STORE = "private, no-store"

/**
 * A response may carry at most this many `product:` tags. Beyond it the `Cache-Tag` header would grow
 * without a useful bound, so the response is not shared at all instead of being tagged partially.
 */
export const MAX_PRODUCT_TAGS = 200

export type CacheHeaders = {
  "Cache-Control": string
  "Cache-Tag"?: string
}

/**
 * Pure: an allow-listed policy plus the request segment produce the response headers. The segment is
 * part of the cache key (URL + segment), so `Vary` is deliberately not set; an empty segment means the
 * key is unknown and the response must not be shared.
 */
export function cacheHeaders(
  policy: CachePolicy | undefined,
  segment: string,
  params: CacheTagParams = {},
): CacheHeaders {
  if (!policy || segment.trim().length === 0) {
    return { "Cache-Control": PRIVATE_NO_STORE }
  }
  const products = new Set(
    (params.products ?? []).map((id) => id.trim()).filter((id) => id.length > 0),
  )
  if (products.size > MAX_PRODUCT_TAGS) {
    return { "Cache-Control": PRIVATE_NO_STORE }
  }
  const tags = [...new Set(policy.tags(params))]
  return {
    "Cache-Control": `public, max-age=${policy.maxAge}, s-maxage=${policy.sMaxAge}`,
    ...(tags.length > 0 ? { "Cache-Tag": tags.join(",") } : {}),
  }
}
