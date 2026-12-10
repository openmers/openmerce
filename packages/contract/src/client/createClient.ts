import type { ClientContext, ClientLink } from "@orpc/client"
import { createORPCClient, ORPCError } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { ContractRouterClient, RouterContract } from "@orpc/contract"
import { OpenAPILink } from "@orpc/openapi/fetch"
import type { admin } from "../admin"
import type { shop } from "../shop"
import { shopCatalog } from "../shop/catalog"
import type { RpcClientOptions } from "./types"

/** Shop surface only: the storefront and the mobile app cannot reach admin procedures. */
export type ShopClient = ContractRouterClient<typeof shop>

/** Admin surface; authenticated by the session cookie or a bearer token from the caller. */
export type AdminClient = ContractRouterClient<typeof admin>

const SHOP_URL = "/rpc/shop"
const ADMIN_URL = "/rpc/admin"
const CATALOG_URL = "/api"

/**
 * Catalog sub-contract for the OpenAPI link: `meta.path` is already `/catalog/...`, so the link only
 * needs the procedure lookups. Keeping it to the reads avoids shipping the whole shop contract.
 */
const CATALOG_CONTRACT = { catalog: shopCatalog } satisfies RouterContract

/**
 * One fetch/header/credential configuration for web and mobile. `createORPCClient` returns a proxy, so a
 * procedure named exactly `apply`, `call` or `bind` would be shadowed by `Function.prototype`; the contract
 * uses names like `applyCoupon`, which the proxy resolves normally.
 */
function transport(options: RpcClientOptions) {
  const { fetch: customFetch, headers, credentials } = options

  return {
    headers: typeof headers === "function" ? () => headers() : headers,
    fetch: (requestUrl: string, init: RequestInit) => {
      const requestInit = credentials ? { ...init, credentials } : init
      const fetchImpl = customFetch ?? ((input: string, next: RequestInit) => fetch(input, next))
      return fetchImpl(requestUrl, requestInit)
    },
  }
}

function createRpcLink(
  defaultUrl: `/${string}`,
  options: RpcClientOptions,
): RPCLink<ClientContext> {
  return new RPCLink<ClientContext>({
    origin: options.origin,
    url: options.url ?? defaultUrl,
    ...transport(options),
  })
}

/**
 * Shop routes served by the Hono RPC app: `POST <url>/<path>` with the plain JSON input, answered with the
 * plain JSON output or a `{ code, message, data? }` failure, which is thrown as an `ORPCError`.
 */
export function shopJsonLink(options: RpcClientOptions = {}): ClientLink<ClientContext> {
  const { headers, fetch } = transport(options)
  const base = `${options.origin ?? ""}${options.url ?? SHOP_URL}`
  return {
    call: async (path, input, callOptions) => {
      const sent = new Headers(typeof headers === "function" ? await headers() : headers)
      sent.set("content-type", "application/json")
      const res = await fetch(`${base}/${path.join("/")}`, {
        method: "POST",
        headers: sent,
        body: JSON.stringify(input ?? {}),
        signal: callOptions.signal,
      })
      const body = (await res.json().catch(() => null)) as {
        code?: string
        message?: string
        data?: unknown
      } | null
      if (res.ok) return body
      throw new ORPCError(body?.code ?? "INTERNAL", {
        message: body?.message,
        data: body?.data,
      })
    },
  }
}

/** Typed Shop API client for the storefront (SSR/browser) and the mobile app. */
export function createShopClient(options: RpcClientOptions = {}): ShopClient {
  const rpc = shopJsonLink(options)
  // Cacheable catalog reads go over `/api` GET so the edge cache can answer them.
  const catalog = new OpenAPILink<ClientContext>(CATALOG_CONTRACT, {
    origin: options.origin,
    url: options.apiUrl ?? CATALOG_URL,
    ...transport(options),
  })
  // One typed surface, two transports: the first path segment picks the link.
  const link: ClientLink<ClientContext> = {
    call: (path, input, callOptions) =>
      (path[0] === "catalog" ? catalog : rpc).call(path, input, callOptions),
  }

  return createORPCClient<ShopClient>(link)
}

/** Typed Admin API client for the admin SPA and tools, with the same factory options as the shop. */
export function createAdminClient(options: RpcClientOptions = {}): AdminClient {
  return createORPCClient<AdminClient>(createRpcLink(ADMIN_URL, options))
}
