import { buildPath } from "./routes"
import { xmlEscape } from "./sitemap"

// Blog RSS 2.0 builder. Pure function: the Astro endpoint loads the latest published posts and
// passes plain data; this module only formats.

export type BlogFeedItem = {
  title: string
  slug: string
  excerpt: string | null
  /** Epoch milliseconds. */
  publishedAt: number
}

export type BlogFeedOptions = {
  origin: string
  lang: string
  defaultLang: string
  title: string
  description: string
}

// XML 1.0 allows TAB, LF and CR; the rest of the C0 range, plus FFFE/FFFF, are invalid.
function text(value: string): string {
  let out = ""
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    const control = code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d
    if (!control && code !== 0xfffe && code !== 0xffff) out += char
  }
  return xmlEscape(out)
}

/** Newest first; `pubDate` is RFC 822 (`toUTCString` emits that format). */
export function buildBlogFeed(items: readonly BlogFeedItem[], options: BlogFeedOptions): string {
  const { origin, lang, defaultLang } = options
  const channelLink = `${origin}${buildPath({ lang, section: "blog" }, defaultLang)}`
  const lines: string[] = []
  const sorted = [...items].sort((a, b) => b.publishedAt - a.publishedAt)
  for (const item of sorted) {
    if (item.slug.length === 0) continue
    const link = `${origin}${buildPath({ lang, section: "blog", slug: item.slug }, defaultLang)}`
    lines.push("    <item>")
    lines.push(`      <title>${text(item.title)}</title>`)
    lines.push(`      <link>${text(link)}</link>`)
    lines.push(`      <guid isPermaLink="true">${text(link)}</guid>`)
    if (item.excerpt) lines.push(`      <description>${text(item.excerpt)}</description>`)
    lines.push(`      <pubDate>${new Date(item.publishedAt).toUTCString()}</pubDate>`)
    lines.push("    </item>")
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "  <channel>",
    `    <title>${text(options.title)}</title>`,
    `    <link>${text(channelLink)}</link>`,
    `    <description>${text(options.description)}</description>`,
    `    <language>${text(lang)}</language>`,
    ...lines,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n")
}
