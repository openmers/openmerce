import type { ClientContext, ClientLink } from "@orpc/client"
import { createORPCClient, ORPCError } from "@orpc/client"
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
const CATALOG_URL = "/api"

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

/** `GET <apiUrl>/catalog/<kebab-name>?<query>`: arrays repeat their key, `undefined` is left out. */
function catalogUrl(base: string, path: readonly string[], input: unknown): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries((input ?? {}) as Record<string, unknown>)) {
    for (const item of [value].flat()) if (item !== undefined) query.append(key, String(item))
  }
  const name = path.map((part) => part.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`))
  return `${base}/${name.join("/")}${query.size ? `?${query}` : ""}`
}

/**
 * Shop routes: cacheable catalog reads are `GET <apiUrl>/catalog/...` with the input as the query string
 * (so the edge cache can answer them); every other route is `POST <url>/<path>` with the plain JSON
 * input. Both answer the plain JSON output or a `{ code, message, data? }` failure, which is thrown as
 * an `ORPCError`.
 */
export function shopJsonLink(options: RpcClientOptions = {}): ClientLink<ClientContext> {
  const { headers, fetch } = transport(options)
  const base = `${options.origin ?? ""}${options.url ?? SHOP_URL}`
  const apiBase = `${options.origin ?? ""}${options.apiUrl ?? CATALOG_URL}`
  return {
    call: async (path, input, callOptions) => {
      const sent = new Headers(typeof headers === "function" ? await headers() : headers)
      const read = path[0] === "catalog"
      if (!read) sent.set("content-type", "application/json")
      const res = await fetch(
        read ? catalogUrl(apiBase, path, input) : `${base}/${path.join("/")}`,
        {
          method: read ? "GET" : "POST",
          headers: sent,
          body: read ? undefined : JSON.stringify(input ?? {}),
          signal: callOptions.signal,
        },
      )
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
  return createORPCClient<ShopClient>(shopJsonLink(options))
}

/** Typed Admin API client for the admin SPA and tools, with the same factory options as the shop. */
export function createAdminClient(options: RpcClientOptions = {}): AdminClient {
  return createORPCClient<AdminClient>(createRpcLink(ADMIN_URL, options))
}
