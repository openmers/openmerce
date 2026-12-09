import type { Hono } from "hono"
import { hc } from "hono/client"
import type { RpcApp } from "../index"

/**
 * Typed `hc` client of the Hono RPC routes that runs `app.request` in-process, so a test goes through
 * the whole shell (channel, CSRF, rate limit) without a server. `cookie` and `headers` are sent on
 * every call.
 */
export function rpcTestClient(
  app: Pick<Hono, "request">,
  host: string,
  cookie?: string,
  headers: Record<string, string> = {},
) {
  return hc<RpcApp>(`http://${host}/rpc`, {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => app.request(input, init),
    headers: { ...(cookie ? { cookie } : {}), ...headers },
  })
}
