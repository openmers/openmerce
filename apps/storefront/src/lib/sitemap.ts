import { buildPath, type Section } from "./routes"

// Sitemap XML builders. Pure functions; the Astro endpoints fetch pages and pass plain data.

export type SitemapType = "products" | "collections" | "pages" | "posts"
export const SITEMAP_TYPES: readonly SitemapType[] = ["products", "collections", "pages", "posts"]

const sectionOf: Record<SitemapType, Section> = {
  products: "products",
  collections: "collections",
  pages: "pages",
  posts: "blog",
}

export type SitemapAlternateInput = { lang: string; slug: string }
export type SitemapItemInput = {
  slug: string
  lastmod: number
  alternates: readonly SitemapAlternateInput[]
}
export type SitemapAlternateLink = { lang: string; href: string }
export type SitemapUrl = {
  loc: string
  lastmod?: number
  alternates: readonly SitemapAlternateLink[]
}

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

export function isoDate(ms: number): string {
  return new Date(ms).toISOString()
}

function sameLang(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/** `/sitemap-{type}-{lang}-{n}.xml` body: loc, optional lastmod, one xhtml:link per language + x-default. */
export function buildUrlset(urls: readonly SitemapUrl[], defaultLang: string): string {
  const body = urls.map((url) => {
    const lines = ["  <url>", `    <loc>${xmlEscape(url.loc)}</loc>`]
    if (url.lastmod !== undefined) lines.push(`    <lastmod>${isoDate(url.lastmod)}</lastmod>`)
    for (const alternate of url.alternates) {
      lines.push(
        `    <xhtml:link rel="alternate" hreflang="${xmlEscape(alternate.lang)}" href="${xmlEscape(alternate.href)}" />`,
      )
    }
    const xDefault = url.alternates.find((alternate) => sameLang(alternate.lang, defaultLang))
    if (xDefault) {
      lines.push(
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(xDefault.href)}" />`,
      )
    }
    lines.push("  </url>")
    return lines.join("\n")
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...body,
    "</urlset>",
    "",
  ].join("\n")
}

export type SitemapIndexEntry = { loc: string; lastmod?: number }

/** `/sitemap.xml` body. */
export function buildSitemapIndex(entries: readonly SitemapIndexEntry[]): string {
  const body = entries.map((entry) => {
    const lastmod =
      entry.lastmod === undefined ? "" : `\n    <lastmod>${isoDate(entry.lastmod)}</lastmod>`
    return `  <sitemap>\n    <loc>${xmlEscape(entry.loc)}</loc>${lastmod}\n  </sitemap>`
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...body,
    "</sitemapindex>",
    "",
  ].join("\n")
}

/** Absolute localized URL for one record in one language. */
export function itemUrl(input: {
  type: SitemapType
  lang: string
  slug: string
  origin: string
  defaultLang: string
}): string {
  const path = buildPath(
    { lang: input.lang, section: sectionOf[input.type], slug: input.slug },
    input.defaultLang,
  )
  return `${input.origin}${path}`
}

/** API page items → sitemap URLs with absolute `loc` and cross-language alternates. */
export function itemUrls(input: {
  type: SitemapType
  lang: string
  origin: string
  defaultLang: string
  items: readonly SitemapItemInput[]
}): SitemapUrl[] {
  return input.items.map((item) => ({
    loc: itemUrl({ ...input, slug: item.slug }),
    lastmod: item.lastmod,
    alternates: item.alternates.map((alternate) => ({
      lang: alternate.lang,
      href: itemUrl({ ...input, lang: alternate.lang, slug: alternate.slug }),
    })),
  }))
}

/** Home + blog of one language, for pages chunk 1. */
export function pageExtras(input: {
  lang: string
  origin: string
  defaultLang: string
  langs: readonly string[]
}): SitemapUrl[] {
  const home = (lang: string) => `${input.origin}${buildPath({ lang }, input.defaultLang)}`
  const blog = (lang: string) =>
    `${input.origin}${buildPath({ lang, section: "blog" }, input.defaultLang)}`
  const homeAlternates = input.langs.map((lang) => ({ lang, href: home(lang) }))
  const blogAlternates = input.langs.map((lang) => ({ lang, href: blog(lang) }))
  return [
    { loc: home(input.lang), alternates: homeAlternates },
    { loc: blog(input.lang), alternates: blogAlternates },
  ]
}
