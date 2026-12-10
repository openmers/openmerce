import type { shop } from "@openmers/contract"
import { shopJsonLink } from "@openmers/contract/client"
import { type ClientContext, type ClientLink, createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { ContractRouterClient } from "@orpc/contract"
import { requestHost } from "./requestHost"

/** Typed Shop API client; the storefront never sees the admin router. */
export type ShopClient = ContractRouterClient<typeof shop>

export type ChannelInfo = { code: string; defaultLang: string; langs: string[] }

/**
 * Request context the API needs to see the same visitor: the cart cookie, the client IP headers
 * (one rate-limit bucket per visitor) and the scheme (the cookie `Secure` flag). `responseCookies`
 * is a per-request collector the caller copies onto its own response.
 */
export type ShopVisitor = {
  cookie?: string | null
  clientAddress?: string | null
  cfConnectingIp?: string | null
  xRealIp?: string | null
  xForwardedFor?: string | null
  proto?: string | null
  responseCookies?: string[]
}

const origin = process.env.OPENMERS_API_ORIGIN ?? "http://localhost:3000"
// Same name as the API's `CHANNEL_HEADER`; the storefront must not import server-side core.
const channel = process.env.OPENMERS_CHANNEL

function visitorHeaders(visitor: ShopVisitor): Record<string, string> {
  const headers: Record<string, string> = {}
  if (visitor.cookie) headers.cookie = visitor.cookie
  if (visitor.cfConnectingIp) headers["cf-connecting-ip"] = visitor.cfConnectingIp
  if (visitor.xRealIp) headers["x-real-ip"] = visitor.xRealIp
  if (visitor.xForwardedFor) headers["x-forwarded-for"] = visitor.xForwardedFor
  // Without an IP header every visitor shares one rate-limit bucket; fall back to the socket address.
  if (!visitor.xForwardedFor && visitor.clientAddress) {
    headers["x-forwarded-for"] = visitor.clientAddress
  }
  if (visitor.proto) headers["x-forwarded-proto"] = visitor.proto
  return headers
}

/**
 * Per-request client. The language header mirrors the API's `x-openmers-lang`; the channel header
 * behaviour is unchanged. Pass a `visitor` only for personalised calls (cart/checkout): catalog
 * reads and `getChannelInfo` stay cookie-less and never cache anything per visitor.
 * `extraHeaders` is read on every request, so a caller can fill it (e.g. `Idempotency-Key`) after
 * the client is created; the checkout form's hidden key lands here.
 */
export function createShopApi(
  lang?: string,
  visitor?: ShopVisitor,
  extraHeaders?: Record<string, string>,
): ShopClient {
  const headers = () => {
    const headers: Record<string, string> = {}
    const host = requestHost.getStore()
    if (host) headers["x-openmers-host"] = host
    if (channel) headers["x-openmers-channel"] = channel
    if (lang) headers["x-openmers-lang"] = lang
    if (visitor) Object.assign(headers, visitorHeaders(visitor))
    if (extraHeaders) Object.assign(headers, extraHeaders)
    return headers
  }
  const collect = visitor
    ? async (url: string, init: RequestInit) => {
        const response = await fetch(url, init)
        visitor.responseCookies?.push(...response.headers.getSetCookie())
        return response
      }
    : undefined
  // Catalog reads stay on the oRPC handler; every other Shop area is a plain JSON Hono route.
  const catalog = new RPCLink({ origin, url: "/rpc/shop", headers, fetch: collect })
  const rest = shopJsonLink({ origin, headers, fetch: collect })
  const link: ClientLink<ClientContext> = {
    call: (path, input, options) =>
      (path[0] === "catalog" ? catalog : rest).call(path, input, options),
  }
  return createORPCClient(link)
}

// The channel does not depend on the visitor's language; cache it briefly per visitor host.
// Only successful lookups are stored, so unknown hosts cannot grow the map.
const CHANNEL_INFO_TTL_MS = 10_000
const channelInfoCache = new Map<string, { at: number; info: ChannelInfo }>()

/** Resolve the channel once per request (short in-memory TTL; no per-request round trip on a hit). */
export async function getChannelInfo(api: ShopClient = createShopApi()): Promise<ChannelInfo> {
  const now = Date.now()
  const key = requestHost.getStore() ?? ""
  const cached = channelInfoCache.get(key)
  if (cached && now - cached.at < CHANNEL_INFO_TTL_MS) return cached.info
  const info = await api.catalog.channelInfo()
  channelInfoCache.set(key, { at: now, info })
  return info
}
