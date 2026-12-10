import { buildPath } from "./routes"
import { itemUrl } from "./sitemap"

// `/llms.txt` discovery document. Pure formatting: the Astro endpoint fetches the public catalog
// sitemap pages and passes plain data; this module never reads a database or a private field.

export type LlmsChannel = {
  code: string
  defaultLang: string
  langs: readonly string[]
}

export type LlmsSitemapItem = { slug: string }
export type LlmsSitemapPage = {
  items: readonly LlmsSitemapItem[]
  nextCursor: string | null
}

export type LlmsSitemapTypes = "products" | "collections" | "pages"

export type LlmsApi = {
  catalog: {
    sitemap(input: {
      type: LlmsSitemapTypes
      lang: string
      limit?: number
    }): Promise<LlmsSitemapPage>
  }
}

export type LlmsTxtInput = {
  origin: string
  host: string
  channel: LlmsChannel
  products: readonly LlmsSitemapItem[]
  collections: readonly LlmsSitemapItem[]
  pages: readonly LlmsSitemapItem[]
}

/** One sitemap page per type keeps the file small; the sitemap link covers the rest. */
export const LLMS_PAGE_LIMIT = 200

const DESTINATION_ESCAPES: Record<string, string> = {
  "<": "%3C",
  ">": "%3E",
  '"': "%22",
  "\\": "%5C",
  "(": "%28",
  ")": "%29",
}

// Control characters and Markdown link delimiters are removed from untrusted catalog text.
function text(value: string): string {
  let out = ""
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) out += " "
    else if (char === "\\") out += "\\\\"
    else if (char === "[") out += "\\["
    else if (char === "]") out += "\\]"
    else out += char
  }
  return out
}

// `buildPath` encodes the slug but leaves `(` and `)`; those would end a Markdown destination early.
function destination(value: string): string {
  let out = ""
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code <= 0x20 || code === 0x7f) {
      out += `%${code.toString(16).padStart(2, "0")}`
    } else {
      out += DESTINATION_ESCAPES[char] ?? char
    }
  }
  return out
}

function link(input: {
  origin: string
  lang: string
  defaultLang: string
  type: LlmsSitemapTypes
  slug: string
}): string {
  const href = itemUrl({
    type: input.type,
    lang: input.lang,
    slug: input.slug,
    origin: input.origin,
    defaultLang: input.defaultLang,
  })
  return `- [${text(input.slug)}](${destination(href)})`
}

function section(input: {
  heading: string
  origin: string
  lang: string
  defaultLang: string
  type: LlmsSitemapTypes
  items: readonly LlmsSitemapItem[]
}): string[] {
  const items = input.items.filter((item) => item.slug.length > 0)
  if (items.length === 0) return []
  const lines = [`## ${input.heading}`, ""]
  for (const item of items) {
    lines.push(
      link({
        origin: input.origin,
        lang: input.lang,
        defaultLang: input.defaultLang,
        type: input.type,
        slug: item.slug,
      }),
    )
  }
  lines.push("")
  return lines
}

/** Markdown body of `/llms.txt`; all links come from the public sitemap read model. */
export function buildLlmsTxt(input: LlmsTxtInput): string {
  const { origin, host, channel } = input
  const lang = channel.defaultLang
  const home = `${origin}${buildPath({ lang }, channel.defaultLang)}`
  const lines = [
    `# ${text(host)}`,
    "",
    `> Public catalog and storefront information for ${text(host)}.`,
    "",
    `Language: ${text(lang)}. Available languages: ${channel.langs.map(text).join(", ")}.`,
    "",
  ]

  lines.push(
    ...section({
      heading: "Products",
      origin,
      lang,
      defaultLang: channel.defaultLang,
      type: "products",
      items: input.products,
    }),
  )
  lines.push(
    ...section({
      heading: "Collections",
      origin,
      lang,
      defaultLang: channel.defaultLang,
      type: "collections",
      items: input.collections,
    }),
  )
  lines.push(
    ...section({
      heading: "Pages and policies",
      origin,
      lang,
      defaultLang: channel.defaultLang,
      type: "pages",
      items: input.pages,
    }),
  )

  lines.push(
    "## Full catalog",
    "",
    `- [Sitemap](${destination(`${origin}/sitemap.xml`)})`,
    `- [Product feed](${destination(`${origin}/feed.xml`)})`,
    `- [Home](${destination(home)})`,
    "",
  )
  return lines.join("\n")
}

/** Fetch one public sitemap page per type and format the discovery document. */
export async function loadLlmsTxt(
  api: LlmsApi,
  channel: LlmsChannel,
  origin: string,
  host: string,
): Promise<string> {
  const lang = channel.defaultLang
  const [products, collections, pages] = await Promise.all([
    api.catalog.sitemap({ type: "products", lang, limit: LLMS_PAGE_LIMIT }),
    api.catalog.sitemap({ type: "collections", lang, limit: LLMS_PAGE_LIMIT }),
    api.catalog.sitemap({ type: "pages", lang, limit: LLMS_PAGE_LIMIT }),
  ])
  return buildLlmsTxt({
    origin,
    host,
    channel,
    products: products.items,
    collections: collections.items,
    pages: pages.items,
  })
}
