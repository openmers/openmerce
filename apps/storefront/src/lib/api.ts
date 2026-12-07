import type { shop } from "@openmers/contract"
import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { ContractRouterClient } from "@orpc/contract"

/** Typed Shop API client; the storefront never sees the admin router. */
export type ShopClient = ContractRouterClient<typeof shop>

export type ChannelInfo = { code: string; defaultLang: string; langs: string[] }

const origin = process.env.OPENMERS_API_ORIGIN ?? "http://localhost:3000"
// Same name as the API's `CHANNEL_HEADER`; the storefront must not import server-side core.
const channel = process.env.OPENMERS_CHANNEL

/**
 * Per-request client. The language header mirrors the API's `x-openmers-lang`; the channel header
 * behaviour is unchanged.
 */
export function createShopApi(lang?: string): ShopClient {
  const link = new RPCLink({
    origin,
    url: "/rpc/shop",
    headers: () => {
      const headers: Record<string, string> = {}
      if (channel) headers["x-openmers-channel"] = channel
      if (lang) headers["x-openmers-lang"] = lang
      return headers
    },
  })
  return createORPCClient(link)
}

// The channel does not depend on the visitor's language; cache it briefly per channel.
const CHANNEL_INFO_TTL_MS = 10_000
let channelInfoCache: { at: number; info: ChannelInfo } | undefined

/** Resolve the channel once per request (short in-memory TTL; no per-request round trip on a hit). */
export async function getChannelInfo(api: ShopClient = createShopApi()): Promise<ChannelInfo> {
  const now = Date.now()
  if (channelInfoCache && now - channelInfoCache.at < CHANNEL_INFO_TTL_MS) {
    return channelInfoCache.info
  }
  const info = await api.catalog.channelInfo()
  channelInfoCache = { at: now, info }
  return info
}
