import { jwks, type Platform } from "@openmers/core"
import type { Context } from "hono"
import type { AppEnv } from "../http/env"

/** `GET /.well-known/jwks.json`: public ES256 key set for embedded app iframes, cached 5 minutes. */
export function jwksRoute(opts: { platform: Platform; now?: () => number }) {
  return async (c: Context<AppEnv>) => {
    const body = await jwks(opts.platform, opts.now?.() ?? Date.now())
    c.header("cache-control", "public, max-age=300")
    return c.json(body)
  }
}
