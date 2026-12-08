import type { APIRoute } from "astro"
import { createShopApi, getChannelInfo } from "../lib/api"
import { buildUrlset, itemUrls, pageExtras, SITEMAP_TYPES, type SitemapType } from "../lib/sitemap"

const CHUNK = 1000

const isType = (value: string): value is SitemapType =>
  (SITEMAP_TYPES as readonly string[]).includes(value)

const xml = (body: string) =>
  new Response(body, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=600",
    },
  })

/** `/sitemap-{type}-{lang}-{n}.xml`: one chunk of URLs with hreflang alternates. */
export const GET: APIRoute = async ({ params, url }) => {
  const info = await getChannelInfo()
  const type = params.type
  const lang = params.lang
  const n = Number(params.n)
  if (
    !type ||
    !isType(type) ||
    !lang ||
    !info.langs.includes(lang) ||
    !Number.isInteger(n) ||
    n < 1
  ) {
    return new Response(null, { status: 404 })
  }

  const api = createShopApi(lang)
  let page = await api.catalog.sitemap({ type, lang, limit: CHUNK })
  for (let i = 1; i < n; i += 1) {
    const cursor = page.nextCursor
    if (!cursor) return new Response(null, { status: 404 })
    page = await api.catalog.sitemap({ type, lang, cursor, limit: CHUNK })
  }

  const urls = itemUrls({
    type,
    lang,
    origin: url.origin,
    defaultLang: info.defaultLang,
    items: page.items,
  })
  if (type === "pages" && n === 1) {
    urls.push(
      ...pageExtras({
        lang,
        origin: url.origin,
        defaultLang: info.defaultLang,
        langs: info.langs,
      }),
    )
  }
  if (urls.length === 0) return new Response(null, { status: 404 })
  return xml(buildUrlset(urls, info.defaultLang))
}
