import type { APIRoute } from "astro"
import { createShopApi, getChannelInfo } from "../lib/api"
import { buildProductFeed, type ProductFeedItem } from "../lib/productFeed"

const PAGE = 100
const MAX_PRODUCTS = 5000

const xml = (body: string) =>
  new Response(body, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=900",
    },
  })

/** `/feed.xml[?lang=]`: Google Merchant style RSS 2.0 over the public catalog listing. */
export const GET: APIRoute = async ({ url }) => {
  const info = await getChannelInfo()
  const lang = url.searchParams.get("lang") ?? info.defaultLang
  if (!info.langs.includes(lang)) return new Response(null, { status: 404 })

  const api = createShopApi(lang)
  const items: ProductFeedItem[] = []
  let cursor: string | undefined
  while (items.length < MAX_PRODUCTS) {
    const page = await api.catalog.list({ cursor, limit: PAGE })
    for (const item of page.items) {
      items.push({
        slug: item.slug,
        sku: item.sku,
        product: item.product,
        name: item.name,
        imageUrl: item.thumb?.url ?? null,
        priceMin: item.priceMin,
        currency: item.currency,
        stockBucket: item.stockBucket,
      })
    }
    if (items.length >= MAX_PRODUCTS) {
      items.length = MAX_PRODUCTS
      break
    }
    if (!page.nextCursor) break
    cursor = page.nextCursor
  }

  return xml(
    buildProductFeed(items, {
      origin: url.origin,
      lang,
      defaultLang: info.defaultLang,
      title: `Product feed (${lang})`,
      description: "Product feed",
    }),
  )
}
