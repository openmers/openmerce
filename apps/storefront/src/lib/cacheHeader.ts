/**
 * Safety net behind the per-page headers: a response that sets a cookie, or a request that carries
 * one, must never enter a shared cache. A page that already chose its own `cache-control` is left
 * alone (anonymous catalog pages may opt into caching later).
 */
export function needsNoStore(request: Request, response: Response): boolean {
  if (response.headers.has("cache-control")) return false
  return response.headers.has("set-cookie") || request.headers.has("cookie")
}
