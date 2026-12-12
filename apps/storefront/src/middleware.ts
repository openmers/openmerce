import { defineMiddleware } from "astro:middleware"
import { RpcError } from "@openmers/contract/client"
import { needsNoStore } from "./lib/cacheHeader"
import { requestClient, requestHost } from "./lib/requestHost"
import { applyBaseSecurityHeaders } from "./lib/securityHeader"
import { visitorFrom } from "./lib/visitor"

// The admin Store tab embeds the storefront in an iframe; only the admin origin may frame it.
const adminOrigin = process.env.OPENMERS_ADMIN_ORIGIN ?? "http://localhost:5173"

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

function originHost(origin: string | null): string | null {
  if (!origin || origin === "null") return null
  try {
    return new URL(origin).host
  } catch {
    return null
  }
}

// Without this a rate limited render surfaces as "page not found".
function tooManyRequests(error: unknown): Response {
  if (!(error instanceof RpcError) || error.code !== "RATE_LIMITED") throw error
  return new Response("Too many requests, please try again in a minute.", {
    status: 429,
    headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "60" },
  })
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request } = context
  // CSRF for the JS-free forms: a state-changing request must come from the same Host. Astro's own
  // check compares against a URL that is wrong behind a proxy, so it is disabled in astro.config.
  // Exempt: mailbox providers post RFC 8058 one-click unsubscribes without an Origin header, and the
  // signed token in the URL already proves the request came from the mail.
  if (!SAFE_METHODS.has(request.method) && new URL(request.url).pathname !== "/unsubscribe") {
    const host = request.headers.get("host")
    if (!host || originHost(request.headers.get("origin")) !== host) {
      return new Response("Forbidden", {
        status: 403,
        headers: { "content-type": "text/plain; charset=utf-8" },
      })
    }
  }
  // Address headers only: cookie-less reads stay anonymous and cacheable.
  const client = { ...visitorFrom(context), cookie: null, responseCookies: undefined }
  const response = await requestClient
    .run(client, () => requestHost.run(request.headers.get("host") ?? "", () => next()))
    .catch(tooManyRequests)
  if (needsNoStore(request, response)) response.headers.set("cache-control", "private, no-store")
  applyBaseSecurityHeaders(request, response)
  response.headers.set("Content-Security-Policy", `frame-ancestors 'self' ${adminOrigin}`)
  return response
})
