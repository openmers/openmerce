import type { APIRoute } from "astro"
import { createShopApi, getChannelInfo } from "../lib/api"
import { buildSitemapIndex, SITEMAP_TYPES, type SitemapIndexEntry } from "../lib/sitemap"

const CHUNK = 1000

const xml = (body: string) =>
  new Response(body, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=600",
    },
  })

/** Sitemap index: one entry per existing chunk of each type/language. */
export const GET: APIRoute = async ({ url }) => {
  const info = await getChannelInfo()
  const origin = url.origin
  const entries: SitemapIndexEntry[] = []
  for (const lang of info.langs) {
    const api = createShopApi(lang)
    for (const type of SITEMAP_TYPES) {
      let cursor: string | undefined
      let n = 1
      do {
        const page = await api.catalog.sitemap({ type, lang, cursor, limit: CHUNK })
        // The pages chunk 1 also carries home + blog, so it always exists.
        if (type === "pages" || page.items.length > 0) {
          entries.push({ loc: `${origin}/sitemap-${type}-${lang}-${n}.xml` })
        }
        cursor = page.nextCursor ?? undefined
        n += 1
      } while (cursor)
    }
  }
  return xml(buildSitemapIndex(entries))
}
