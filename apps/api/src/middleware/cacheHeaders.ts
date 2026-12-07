import {
  type CacheHeaders,
  type CacheTagParams,
  cachePolicy,
  PRIVATE_NO_STORE,
  pickLang,
  cacheHeaders as policyHeaders,
  resolveRequestChannel,
  segmentKey,
} from "@openmers/core"
import type { Context, Next } from "hono"
import type { AppEnv } from "../http/env"

export type ResponseCacheInput = {
  method: string
  path: string
  /** Anonymous segment; `undefined` for a session-bearing or unresolved request (never shared). */
  segment?: string
  /** Public ids the handler knows about; a missing value simply produces no tag. */
  params?: CacheTagParams
}

/**
 * Pure (`05-onbellek` §4): only a GET on an allow-listed `/api` route with a resolved segment becomes
 * `public`; every other response is `private, no-store`. Session-bearing requests never take this
 * path, because their prices are segment-specific.
 */
export function responseCacheHeaders(input: ResponseCacheInput): CacheHeaders {
  if (
    input.method.toUpperCase() !== "GET" ||
    !input.path.startsWith("/api/") ||
    !input.segment ||
    input.segment.trim().length === 0
  ) {
    return { "Cache-Control": PRIVATE_NO_STORE }
  }
  return policyHeaders(cachePolicy(input.path), input.segment, input.params)
}

/**
 * `om_s` is the customer session cookie and `om_a` the admin one; an Authorization header is a customer
 * or machine token. None of them may ever share an edge entry.
 */
function hasSession(c: Context<AppEnv>): boolean {
  if (c.req.header("authorization")) return true
  return /(?:^|;\s*)(?:om_s|om_a)=/.test(c.req.header("cookie") ?? "")
}

/** The anonymous segment (channel + language + default currency + no price lists) or `undefined`. */
export function anonymousSegment(c: Context<AppEnv>): string | undefined {
  if (hasSession(c)) return undefined
  const context = c.get("apiContext")
  if (!context) return undefined
  try {
    const resolved = resolveRequestChannel({
      snapshot: context.snapshot,
      host: context.host,
      channelHeader: context.channelHeader,
    })
    if (resolved.kind !== "serve") return undefined
    return segmentKey({
      channel: resolved.channel.publicId,
      lang: pickLang(context.lang ?? undefined, resolved.lang, resolved.channel),
      currency: resolved.channel.defaultCurrency,
      priceListIds: [],
    })
  } catch {
    return undefined
  }
}

/** A response that already refuses shared caching keeps its exact header (e.g. the oRPC `no-store`). */
function isPrivateOrNoStore(cacheControl: string): boolean {
  return cacheControl
    .toLowerCase()
    .split(",")
    .some((part) => {
      const value = part.trim()
      return value === "private" || value.startsWith("private=") || value === "no-store"
    })
}

/**
 * Writes cache headers after the handler ran. A `Set-Cookie` response is personal by definition, so it
 * can never be `public`: an absent or shared `Cache-Control` becomes `private, no-store`, while an
 * existing `private`/`no-store` is left untouched. Otherwise an already-set `Cache-Control`
 * (e.g. the oRPC `no-store` of a personal route, `/storage/*`, JWKS) wins: this middleware only fills
 * the gap.
 */
export function cacheHeaders() {
  return async (c: Context<AppEnv>, next: Next): Promise<void> => {
    await next()
    if (c.res.headers.has("Set-Cookie")) {
      const current = c.res.headers.get("Cache-Control")
      if (!current || !isPrivateOrNoStore(current)) {
        c.res.headers.set("Cache-Control", PRIVATE_NO_STORE)
      }
      c.res.headers.delete("Cache-Tag")
      return
    }
    if (c.res.headers.has("Cache-Control")) return
    const headers = responseCacheHeaders({
      method: c.req.method,
      path: c.req.path,
      segment: anonymousSegment(c),
      params: c.get("apiContext")?.cacheParams,
    })
    for (const [name, value] of Object.entries(headers)) c.res.headers.set(name, value)
  }
}
