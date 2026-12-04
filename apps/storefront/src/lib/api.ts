import type { shop } from "@openmers/contract"
import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { ContractRouterClient } from "@orpc/contract"

/** Typed Shop API client; the storefront never sees the admin router. */
export type ShopClient = ContractRouterClient<typeof shop>

const origin = process.env.OPENMERS_API_ORIGIN ?? "http://localhost:3000"
// Same name as the API's `CHANNEL_HEADER`; the storefront must not import server-side core.
const channel = process.env.OPENMERS_CHANNEL

// shortcut: Node fetch drops a custom Host header, so the API resolves the channel from its own
// host (fine for localhost dev) or from OPENMERS_CHANNEL; forward the visitor's Host once the API
// trusts a proxy header for multi-domain stores.
const link = new RPCLink({
  origin,
  url: "/rpc/shop",
  headers: () => (channel ? { "x-openmers-channel": channel } : {}),
})

export const shopApi: ShopClient = createORPCClient(link)
