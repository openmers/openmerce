import { buildPath } from "./routes"
import { xmlEscape } from "./sitemap"

// Product feed (Google Merchant style RSS 2.0) builders. Pure functions: the Astro endpoint
// pages the public catalog and passes plain data; this module only formats.

export type ProductStockBucket = "out" | "low" | "in_stock"

/** One public catalog card, reduced to the fields the feed needs. */
export type ProductFeedItem = {
  slug: string
  sku: string
  product: string
  name: string
  imageUrl: string | null
  /** Integer minor units, or `null` for price on request. */
  priceMin: number | null
  currency: string
  stockBucket: ProductStockBucket
}

export type ProductFeedOptions = {
  origin: string
  lang: string
  defaultLang: string
  title: string
  description: string
}

const MAX_DESCRIPTION = 5000

// XML 1.0 allows TAB, LF and CR; the rest of the C0 range, plus FFFE/FFFF, are invalid.
function stripInvalidXml(value: string): string {
  let out = ""
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    const control = code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d
    if (!control && code !== 0xfffe && code !== 0xffff) out += char
  }
  return out
}

function text(value: string, max = Number.POSITIVE_INFINITY): string {
  return xmlEscape(stripInvalidXml(value).slice(0, max))
}

/** Real currency exponent from `Intl`, so 0-decimal (JPY) and 3-decimal (KWD) stay correct. */
export function currencyDigits(currency: string): number {
  try {
    const options = new Intl.NumberFormat("en", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).resolvedOptions()
    return options.maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

/** `1234, "TRY"` → `"12.34 TRY"`; `1234, "JPY"` → `"1234 JPY"`; `1234, "KWD"` → `"1.234 KWD"`. */
export function formatPrice(minorUnits: number, currency: string): string {
  const code = currency.toUpperCase()
  const digits = currencyDigits(code)
  return `${(minorUnits / 10 ** digits).toFixed(digits)} ${code}`
}

function absoluteUrl(origin: string, url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  return `${origin}${url.startsWith("/") ? "" : "/"}${url}`
}

function availability(bucket: ProductStockBucket): string {
  return bucket === "out" ? "out_of_stock" : "in_stock"
}

/** RSS 2.0 with the Google Merchant namespace; one item per priced, linked product. */
export function buildProductFeed(
  items: readonly ProductFeedItem[],
  options: ProductFeedOptions,
): string {
  const channelLink = `${options.origin}${buildPath({ lang: options.lang }, options.defaultLang)}`
  const lines: string[] = []
  for (const item of items) {
    // Price on request and missing slug cannot produce a valid feed item.
    if (item.priceMin === null || item.slug.length === 0) continue
    const path = buildPath(
      { lang: options.lang, section: "products", slug: item.slug },
      options.defaultLang,
    )
    const link = `${options.origin}${path}`
    const id = item.sku.length > 0 ? item.sku : item.product
    lines.push("    <item>")
    lines.push(`      <g:id>${text(id)}</g:id>`)
    lines.push(`      <g:title>${text(item.name)}</g:title>`)
    lines.push(`      <g:description>${text(item.name, MAX_DESCRIPTION)}</g:description>`)
    lines.push(`      <g:link>${text(link)}</g:link>`)
    if (item.imageUrl) {
      lines.push(
        `      <g:image_link>${text(absoluteUrl(options.origin, item.imageUrl))}</g:image_link>`,
      )
    }
    lines.push(`      <g:price>${text(formatPrice(item.priceMin, item.currency))}</g:price>`)
    lines.push(`      <g:availability>${availability(item.stockBucket)}</g:availability>`)
    lines.push("      <g:condition>new</g:condition>")
    lines.push("    </item>")
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    `    <title>${text(options.title)}</title>`,
    `    <link>${text(channelLink)}</link>`,
    `    <description>${text(options.description)}</description>`,
    ...lines,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n")
}
