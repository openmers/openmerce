import { hc } from "hono/client"
import type { ContractClient } from "../shared/procedure"
import { RpcError } from "../shared/rpcError"
import type { shop } from "../shop"
import type { RpcClientOptions } from "./types"

/** Shop surface only: the storefront and the mobile app cannot reach admin procedures. */
export type ShopClient = ContractClient<typeof shop>

const SHOP_URL = "/rpc/shop"
const CATALOG_URL = "/api"

type Endpoint = (args: { json?: unknown; query?: unknown }) => Promise<Response>

/** The `$get` / `$post` of an untyped `hc` proxy at `path`. */
function endpoint(root: unknown, path: readonly string[], method: "$get" | "$post"): Endpoint {
  let node = root as Record<string, unknown>
  for (const part of path) node = node[part] as Record<string, unknown>
  return node[method] as Endpoint
}

/** `rpc.a.b(input)` → `call(["a", "b"], input)`; every property is a path segment, even `apply`. */
function callProxy(
  call: (path: string[], input: unknown) => Promise<unknown>,
  path: string[] = [],
) {
  const target = () => {}
  return new Proxy(target, {
    get: (_target, key) =>
      typeof key === "string" && key !== "then" ? callProxy(call, [...path, key]) : undefined,
    apply: (_target, _this, args: unknown[]) => call(path, args[0]),
  }) as unknown
}

/** Plain JSON output on success; a `{ code, message, data? }` failure body is thrown as `RpcError`. */
async function unwrap(res: Response): Promise<unknown> {
  const body = (await res.json().catch(() => null)) as {
    code?: string
    message?: string
    data?: unknown
  } | null
  if (res.ok) return body
  throw new RpcError(body?.code ?? "INTERNAL", {
    message: body?.message,
    data: body?.data,
    status: res.status,
  })
}

/**
 * Typed Shop API client for the storefront (SSR/browser) and the mobile app, on top of `hc`. Cacheable
 * catalog reads are `GET <apiUrl>/catalog/<kebab-name>?<query>` (so the edge cache can answer them;
 * arrays repeat their key); every other route is `POST <url>/<path>` with the plain JSON input.
 */
export function createShopClient(options: RpcClientOptions = {}): ShopClient {
  const { fetch: customFetch, headers, credentials, origin = "" } = options
  const hcOptions = {
    headers: async () =>
      Object.fromEntries(new Headers(typeof headers === "function" ? await headers() : headers)),
    fetch: ((url: string, init: RequestInit) => {
      const requestInit = credentials ? { ...init, credentials } : init
      return customFetch ? customFetch(url, requestInit) : fetch(url, requestInit)
    }) as typeof fetch,
  }
  const rpc = hc(`${origin}${options.url ?? SHOP_URL}`, hcOptions)
  const rest = hc(`${origin}${options.apiUrl ?? CATALOG_URL}`, hcOptions)
  return callProxy(async (path, input) => {
    if (path[0] !== "catalog") {
      return unwrap(await endpoint(rpc, path, "$post")({ json: input ?? {} }))
    }
    const kebab = path.map((part) => part.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`))
    return unwrap(await endpoint(rest, kebab, "$get")({ query: input ?? {} }))
  }) as ShopClient
}
