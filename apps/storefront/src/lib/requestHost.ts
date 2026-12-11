import { AsyncLocalStorage } from "node:async_hooks"
import type { ShopVisitor } from "./api"

// The API call is server to server, so its Host is the API's own address; the visitor's domain
// (which selects the channel) travels in a header. Set once per request by the middleware.
export const requestHost = new AsyncLocalStorage<string>()

// The visitor's address chain, for the API's per-client rate limit: without it every cookie-less
// read counts against the storefront server's own address.
export const requestClient = new AsyncLocalStorage<ShopVisitor>()
