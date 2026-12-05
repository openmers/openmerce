import type { ClientContext } from "@orpc/client"
import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { ContractRouterClient } from "@orpc/contract"
import type { admin } from "../admin"
import type { shop } from "../shop"
import type { RpcClientOptions } from "./types"

/** Shop surface only: the storefront and the mobile app cannot reach admin procedures. */
export type ShopClient = ContractRouterClient<typeof shop>

/** Admin surface; authenticated by the session cookie or a bearer token from the caller. */
export type AdminClient = ContractRouterClient<typeof admin>

const SHOP_URL = "/rpc/shop"
const ADMIN_URL = "/rpc/admin"

/**
 * One fetch/header/credential configuration for web and mobile. `createORPCClient` returns a proxy, so a
 * procedure named exactly `apply`, `call` or `bind` would be shadowed by `Function.prototype`; the contract
 * uses names like `applyCoupon`, which the proxy resolves normally.
 */
function createLink(defaultUrl: `/${string}`, options: RpcClientOptions): RPCLink<ClientContext> {
  const { origin, url = defaultUrl, fetch: customFetch, headers, credentials } = options

  return new RPCLink<ClientContext>({
    origin,
    url,
    headers: typeof headers === "function" ? () => headers() : headers,
    fetch: (requestUrl, init) => {
      const requestInit = credentials ? { ...init, credentials } : init
      const fetchImpl = customFetch ?? ((input: string, next: RequestInit) => fetch(input, next))
      return fetchImpl(requestUrl, requestInit)
    },
  })
}

/** Typed Shop API client for the storefront (SSR/browser) and the mobile app. */
export function createShopClient(options: RpcClientOptions = {}): ShopClient {
  return createORPCClient<ShopClient>(createLink(SHOP_URL, options))
}

/** Typed Admin API client for the admin SPA and tools, with the same factory options as the shop. */
export function createAdminClient(options: RpcClientOptions = {}): AdminClient {
  return createORPCClient<AdminClient>(createLink(ADMIN_URL, options))
}
