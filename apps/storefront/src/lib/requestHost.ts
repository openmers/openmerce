import { AsyncLocalStorage } from "node:async_hooks"

// The API call is server to server, so its Host is the API's own address; the visitor's domain
// (which selects the channel) travels in a header. Set once per request by the middleware.
export const requestHost = new AsyncLocalStorage<string>()
