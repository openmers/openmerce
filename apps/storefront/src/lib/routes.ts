// Language-aware storefront URLs. Channel default language is prefix-less; other channel
// languages live under `/{lang}/`. Pure functions only (no Astro, no I/O).

export type Section = "products" | "collections" | "pages" | "blog"

type SectionTable = Record<Section, string>

/** English names also back every unknown language. */
const english: SectionTable = {
  products: "products",
  collections: "collections",
  pages: "pages",
  blog: "blog",
}

/** Localized section names; unknown languages fall back to English names. */
export const sectionNames: Record<string, SectionTable> = {
  en: english,
  tr: { products: "urunler", collections: "koleksiyonlar", pages: "sayfalar", blog: "blog" },
  de: { products: "produkte", collections: "kollektionen", pages: "seiten", blog: "blog" },
  fr: { products: "produits", collections: "collections", pages: "pages", blog: "blog" },
  es: { products: "productos", collections: "colecciones", pages: "paginas", blog: "blog" },
}

export type Alternate = { lang: string; path: string }

export type PathOptions = { defaultLang: string; langs: readonly string[] }

export type ParsedPath =
  | { lang: string; section?: Section; slug?: string }
  | { redirect: string }
  | null

function table(lang: string): SectionTable {
  return sectionNames[lang.toLowerCase()] ?? english
}

function sectionFor(lang: string, name: string): Section | undefined {
  const wanted = name.toLowerCase()
  for (const [section, value] of Object.entries(table(lang))) {
    if (value.toLowerCase() === wanted) return section as Section
  }
  return undefined
}

/** Any known language's table maps this name to a section (used to localize a wrong-language URL). */
function sectionAcrossLanguages(name: string): Section | undefined {
  const wanted = name.toLowerCase()
  for (const names of Object.values(sectionNames)) {
    for (const [section, value] of Object.entries(names)) {
      if (value.toLowerCase() === wanted) return section as Section
    }
  }
  return undefined
}

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

function sameLang(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * Parse a raw `pathname`. Returns the language + section + decoded slug, a permanent redirect
 * target, or `null` (404). Does not look at `Accept-Language`.
 */
export function parsePath(pathname: string, options: PathOptions): ParsedPath {
  const segments = pathname.split("/").filter((s) => s.length > 0)
  let lang = options.defaultLang
  let index = 0

  if (segments.length > 0) {
    const match = options.langs.find((l) => sameLang(l, segments[0] as string))
    if (match) {
      if (sameLang(match, options.defaultLang)) {
        const rest = segments.slice(1)
        return { redirect: rest.length > 0 ? `/${rest.join("/")}` : "/" }
      }
      lang = match
      index = 1
    }
  }

  const rest = segments.slice(index)
  if (rest.length === 0) return { lang }

  const section = sectionFor(lang, rest[0] as string)
  if (!section) {
    // A section name from another language: 301 to the localized path.
    const other = sectionAcrossLanguages(rest[0] as string)
    if (!other) return null
    const slug = rest.length > 1 ? decode(rest.slice(1).join("/")) : null
    if (slug === null) return null
    return { redirect: buildPath({ lang, section: other, slug }, options.defaultLang) }
  }

  if (rest.length === 1) return { lang, section }
  const slug = decode(rest.slice(1).join("/"))
  if (slug === null) return null
  return { lang, section, slug }
}

export type PathTarget = { lang: string; section?: Section; slug?: string }

/** Build a storefront path; slugs are always `encodeURIComponent`-encoded. */
export function buildPath(target: PathTarget, defaultLang: string): string {
  const prefix = sameLang(target.lang, defaultLang) ? "" : `/${target.lang}`
  if (!target.section) return prefix || "/"
  const name = table(target.lang)[target.section]
  const slug = target.slug === undefined ? "" : `/${encodeURIComponent(target.slug)}`
  return `${prefix}/${name}${slug}`
}
