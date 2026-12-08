import type { APIRoute } from "astro"
import { robotsTxt } from "../lib/robots"

/** Per-domain robots.txt; the sitemap URL uses the request origin. */
export const GET: APIRoute = async ({ url }) =>
  new Response(robotsTxt(url.origin), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=600",
    },
  })
