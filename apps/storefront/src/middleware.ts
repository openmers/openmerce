import { defineMiddleware } from "astro:middleware"
import { RpcError } from "@openmers/contract/client"
import { needsNoStore } from "./lib/cacheHeader"
import { isCrossSiteRequest } from "./lib/csrfGuard"
import { requestClient, requestHost } from "./lib/requestHost"
import { applyBaseSecurityHeaders } from "./lib/securityHeader"
import { visitorFrom } from "./lib/visitor"

// The admin Store tab embeds the storefront in an iframe; only the admin origin may frame it.
const adminOrigin = process.env.OPENMERS_ADMIN_ORIGIN ?? "http://localhost:5173"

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
  if (isCrossSiteRequest(request)) {
    return new Response("Forbidden", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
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
