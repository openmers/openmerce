/** Minimal fetch signature shared by browsers, Node and React Native. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

/** Static headers or a function resolved on every call (so tokens can be refreshed). */
export type HeaderSource =
  | Record<string, string>
  | Headers
  | (() => Record<string, string> | Headers | Promise<Record<string, string> | Headers>)

export interface RpcClientOptions {
  /**
   * Absolute API origin, e.g. `https://api.example.com`.
   * Omit in a browser that talks to the same origin; mobile always passes it.
   */
  origin?: string
  /**
   * RPC base path, without a trailing slash.
   * Defaults to `/rpc/shop` for `createShopClient` and `/rpc/admin` for `createAdminClient`.
   */
  url?: `/${string}`
  /**
   * OpenAPI base for cacheable catalog reads (`GET /catalog/...`), without a trailing slash.
   * Defaults to `/api`; the RPC `url` above never affects it.
   */
  apiUrl?: `/${string}`
  /** Custom fetch; useful for tests, a proxy, or a runtime without a global fetch. */
  fetch?: FetchLike
  /** Headers merged into every request (channel, locale, bearer token, ...). */
  headers?: HeaderSource
  /** Fetch credentials mode; pass `"include"` when the admin session cookie must travel. */
  credentials?: RequestCredentials
}
