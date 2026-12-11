/**
 * Baseline headers for storefront pages. Framing stays governed by the CSP in the middleware (the
 * admin embeds the store), and a page that chose a stricter referrer policy keeps it.
 */
export function applyBaseSecurityHeaders(request: Request, response: Response): void {
  response.headers.set("x-content-type-options", "nosniff")
  if (!response.headers.has("referrer-policy")) {
    response.headers.set("referrer-policy", "strict-origin-when-cross-origin")
  }
  const https =
    request.url.startsWith("https:") || request.headers.get("x-forwarded-proto") === "https"
  // No includeSubDomains: the shop may not own every subdomain of its domain.
  if (https) response.headers.set("strict-transport-security", "max-age=31536000")
}
