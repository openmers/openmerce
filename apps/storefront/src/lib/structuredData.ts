import type { ProductModel, ProductStockBucket } from "./present"

export { jsonLdScript } from "./jsonld"

const SCHEMA = "https://schema.org"

const availability: Record<ProductStockBucket, string> = {
  in_stock: `${SCHEMA}/InStock`,
  low: `${SCHEMA}/LimitedAvailability`,
  out: `${SCHEMA}/OutOfStock`,
}

/** Absolute URL for JSON-LD/OG; storage may return root-relative paths. */
export function absoluteUrl(origin: string, url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`
}

/** Minor units → decimal string in the currency's own precision (e.g. 1000 → "10.00"). */
export function priceValue(minor: number, currency: string): string {
  const digits =
    new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  return (minor / 10 ** digits).toFixed(digits)
}

export type Crumb = { name: string; url?: string | null }

/** BreadcrumbList from Home to the current page; a crumb without `url` is the current page. */
export function breadcrumbJsonLd(crumbs: readonly Crumb[]): Record<string, unknown> {
  return {
    "@context": SCHEMA,
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      ...(crumb.url ? { item: crumb.url } : {}),
    })),
  }
}

export type ProductJsonLdInput = {
  product: ProductModel
  canonicalUrl: string
  origin: string
  /** Approved-review summary; omitted (never zero-filled) when the app is off or nothing is rated. */
  rating?: { average: number | null; count: number } | null
}

/** Product + offers. Ratings come only from real approved reviews, never fabricated. */
export function productJsonLd(input: ProductJsonLdInput): Record<string, unknown> {
  const { product, canonicalUrl, origin, rating } = input
  const { min, max, currency } = product.price
  const common = {
    priceCurrency: currency,
    availability: availability[product.stockBucket],
    url: canonicalUrl,
  }
  const offers =
    min === null
      ? undefined
      : max !== null && max > min
        ? {
            "@type": "AggregateOffer",
            lowPrice: priceValue(min, currency),
            highPrice: priceValue(max, currency),
            ...(product.variants.length > 0 ? { offerCount: product.variants.length } : {}),
            ...common,
          }
        : { "@type": "Offer", price: priceValue(min, currency), ...common }
  const images = product.images.map((img) => absoluteUrl(origin, img.src))
  const sku = product.variants[0]?.sku
  return {
    "@context": SCHEMA,
    "@type": "Product",
    name: product.title,
    description: product.description ?? undefined,
    sku,
    image: images.length > 0 ? images : undefined,
    offers,
    aggregateRating:
      rating && rating.count > 0 && rating.average !== null
        ? {
            "@type": "AggregateRating",
            ratingValue: Math.round(rating.average * 10) / 10,
            reviewCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          }
        : undefined,
  }
}

/** WebSite; `searchUrl` (absolute search page) adds a sitelinks SearchAction. */
export function websiteJsonLd(input: {
  name: string
  url: string
  searchUrl?: string
}): Record<string, unknown> {
  return {
    "@context": SCHEMA,
    "@type": "WebSite",
    name: input.name,
    url: input.url,
    potentialAction: input.searchUrl
      ? {
          "@type": "SearchAction",
          target: `${input.searchUrl}?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        }
      : undefined,
  }
}

/** ItemList of the products shown on a collection page, in display order. */
export function collectionItemListJsonLd(input: {
  name: string
  url: string
  origin: string
  items: readonly { name: string; href: string }[]
}): Record<string, unknown> {
  return {
    "@context": SCHEMA,
    "@type": "ItemList",
    name: input.name,
    url: input.url,
    numberOfItems: input.items.length,
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: absoluteUrl(input.origin, item.href),
    })),
  }
}

export function organizationJsonLd(input: { name: string; url: string }): Record<string, unknown> {
  return { "@context": SCHEMA, "@type": "Organization", name: input.name, url: input.url }
}
