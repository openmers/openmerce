import { API_KEY_DISPLAY_PREFIX_LENGTH, isBlockedAddress, type Platform } from "@openmers/core"
import type { MiddlewareHandler } from "hono"
import type { AppEnv } from "../http/env"
import { apiError } from "../http/errors"
import { WEBHOOK_PREFIX } from "./csrfOrigin"

/** Route groups with separate budgets (`06-guvenlik-ve-yetki`: login, checkout, search); the rest is `api`. */
const GROUPS: readonly [RegExp, string][] = [
  [/\/(auth|login|sign-?in)(\/|$)/i, "login"],
  [/\/checkout(\/|$)/i, "checkout"],
  [/\/search(\/|$)/i, "search"],
  [/\/uploads(\/|$)/i, "upload"],
  [/\/backInStock\/subscribe(\/|$)/i, "form"],
]

export function routeGroup(path: string): string {
  return GROUPS.find(([re]) => re.test(path))?.[1] ?? "api"
}

const BEARER = /^Bearer +(\S+) *$/i

/**
 * Non-secret identifier of a machine key (`omk_...`) from the `Authorization` header, or `null` when
 * the request carries none. Only the display prefix (the same one stored as `keyPrefix`) is used, so the
 * secret never reaches the bucket name.
 */
export function machineKeyId(header: (name: string) => string | undefined): string | null {
  const token = BEARER.exec(header("authorization") ?? "")?.[1]
  return token?.startsWith("omk_") ? token.slice(0, API_KEY_DISPLAY_PREFIX_LENGTH) : null
}

/**
 * Client address for the bucket key. `peer` is the socket address (Node only; Workers have none and
 * Cloudflare sets `cf-connecting-ip` itself). Forwarding headers count only when the peer is a local
 * or private one (reverse proxy, storefront server), and then the last public hop wins: earlier
 * `x-forwarded-for` entries are whatever the client sent.
 * `isProxy` replaces the local/private default with the operator's list (`OPENMERS_TRUSTED_PROXIES`).
 */
export function clientOf(
  header: (name: string) => string | undefined,
  peer: string | undefined,
  behindCloudflare = false,
  isProxy: (address: string) => boolean = isBlockedAddress,
): string {
  const cf = !peer || behindCloudflare ? header("cf-connecting-ip") : undefined
  if (cf) return cf
  if (peer && !isProxy(peer)) return peer
  const hops = (header("x-forwarded-for")?.split(",") ?? []).map((h) => h.trim()).filter(Boolean)
  return (
    hops.findLast((h) => !isProxy(h)) ?? hops.at(-1) ?? header("x-real-ip") ?? peer ?? "unknown"
  )
}

export type RateLimitOptions = {
  platform: Pick<Platform, "rateLimit">
  /** Limiter error; defaults to `console.error`. */
  log?: (message: string, error: unknown) => void
  /** Cloudflare sits in front of a Node server: take `cf-connecting-ip` from any peer. */
  behindCloudflare?: boolean
  /** Which addresses may set forwarding headers; defaults to local and private ones. */
  isProxy?: (address: string) => boolean
}

/**
 * Request limiting: bucket = channel + route group + client; a machine key (`Authorization: Bearer
 * omk_...`) also counts against a bucket of its non-secret key id, so one key is capped across IPs. 429 + `Retry-After` when exceeded. If the limiter errors, the request
 * passes and is logged (fail-open). Webhooks are excluded (signed, the provider retries). Mounted after the
 * channel middleware.
 */
export function rateLimit(opts: RateLimitOptions): MiddlewareHandler<AppEnv> {
  const log = opts.log ?? ((m, e) => console.error(m, e))
  return async (c, next) => {
    if (c.req.path.startsWith(WEBHOOK_PREFIX)) return next()
    const group = routeGroup(c.req.path)
    const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined
    const client = clientOf(
      (n) => c.req.header(n),
      env?.incoming?.socket?.remoteAddress,
      opts.behindCloudflare,
      opts.isProxy,
    )
    // The key id is unauthenticated (anyone can send a made-up `omk_` header), so the client bucket
    // always applies; the key bucket is an extra cap that stops one key from draining a shared IP's budget.
    const keyId = machineKeyId((n) => c.req.header(n))
    const prefix = `${c.get("channel")}:${group}:`
    const keys = keyId ? [`${prefix}${client}`, `${prefix}key:${keyId}`] : [`${prefix}${client}`]
    let result: Awaited<ReturnType<Platform["rateLimit"]>> = { ok: true }
    try {
      for (const key of keys) {
        result = await opts.platform.rateLimit(key)
        if (!result.ok) break
      }
    } catch (error) {
      log("rate limit hatası, istek geçiriliyor", error)
      return next()
    }
    if (result.ok) return next()
    const res = apiError(c, 429, "RATE_LIMITED")
    res.headers.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfter ?? 60))))
    return res
  }
}
