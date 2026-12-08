// robots.txt is per channel/domain; the caller passes the request origin. No custom text setting yet.

/** Paths that exist as cart/checkout/account entries; none of them should be indexed. */
export const DISALLOWED_PATHS = ["/cart", "/checkout", "/account"] as const

export function robotsTxt(origin: string, disallow: readonly string[] = DISALLOWED_PATHS): string {
  const base = origin.replace(/\/+$/, "")
  return [
    "User-agent: *",
    "Allow: /",
    ...disallow.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ].join("\n")
}
