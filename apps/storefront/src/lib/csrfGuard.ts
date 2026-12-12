const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

function originHost(origin: string | null): string | null {
  if (!origin || origin === "null") return null
  try {
    return new URL(origin).host
  } catch {
    return null
  }
}

/**
 * CSRF for the JS-free forms: a state-changing request must come from the same Host. Astro's own
 * check compares against a URL that is wrong behind a proxy, so it is disabled in astro.config.
 * Exempt: mailbox providers post RFC 8058 one-click unsubscribes without an Origin header, and the
 * signed token in the URL already proves the request came from the mail.
 */
export function isCrossSiteRequest(request: Request): boolean {
  if (SAFE_METHODS.has(request.method) || new URL(request.url).pathname === "/unsubscribe") {
    return false
  }
  const host = request.headers.get("host")
  return !host || originHost(request.headers.get("origin")) !== host
}
