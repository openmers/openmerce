import type { APIRoute } from "astro"
import { createShopApi, getChannelInfo } from "../../lib/api"
import { buildBlogFeed } from "../../lib/blogFeed"

const MAX_POSTS = 30

/** `/blog/feed.xml[?lang=]`: RSS 2.0 over the latest published posts; 404 when there are none. */
export const GET: APIRoute = async ({ url }) => {
  const info = await getChannelInfo()
  const lang = url.searchParams.get("lang") ?? info.defaultLang
  if (!info.langs.includes(lang)) return new Response(null, { status: 404 })

  const page = await createShopApi(lang).catalog.posts({ limit: MAX_POSTS })
  if (page.items.length === 0) return new Response(null, { status: 404 })

  const body = buildBlogFeed(
    page.items.map((item) => ({
      title: item.title,
      slug: item.slug,
      excerpt: item.excerpt,
      publishedAt: item.publishedAt,
    })),
    { origin: url.origin, lang, defaultLang: info.defaultLang, title: "Blog", description: "Blog" },
  )
  return new Response(body, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=900",
    },
  })
}
