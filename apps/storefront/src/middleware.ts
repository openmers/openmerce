import { defineMiddleware } from "astro:middleware"
import { needsNoStore } from "./lib/cacheHeader"
import { requestHost } from "./lib/requestHost"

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

export const onRequest = defineMiddleware(async (context, next) => {
  const { request } = context
  // CSRF for the JS-free forms: a state-changing request must come from the same Host. Astro's own
  // check compares against a URL that is wrong behind a proxy, so it is disabled in astro.config.
  if (!SAFE_METHODS.has(request.method)) {
    const host = request.headers.get("host")
    if (!host || originHost(request.headers.get("origin")) !== host) {
      return new Response("Forbidden", {
        status: 403,
        headers: { "content-type": "text/plain; charset=utf-8" },
      })
    }
  }
  const response = await requestHost.run(request.headers.get("host") ?? "", () => next())
  if (needsNoStore(request, response)) response.headers.set("cache-control", "private, no-store")
  response.headers.set("Content-Security-Policy", `frame-ancestors 'self' ${adminOrigin}`)
  return response
})
