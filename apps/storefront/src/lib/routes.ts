// Language-aware storefront URLs. Channel default language is prefix-less; other channel
// languages live under `/{lang}/`. Pure functions only (no Astro, no I/O).

export type Section = "products" | "collections" | "pages" | "blog" | "cart"

type SectionTable = Record<Section, string>

/** English names also back every unknown language. */
const english: SectionTable = {
  products: "products",
  collections: "collections",
  pages: "pages",
  blog: "blog",
  cart: "cart",
}

/** Localized section names; unknown languages fall back to English names. */
export const sectionNames: Record<string, SectionTable> = {
  en: english,
  tr: {
    products: "urunler",
    collections: "koleksiyonlar",
    pages: "sayfalar",
    blog: "blog",
    cart: "sepet",
  },
  de: {
    products: "produkte",
    collections: "kollektionen",
    pages: "seiten",
    blog: "blog",
    cart: "warenkorb",
  },
  fr: {
    products: "produits",
    collections: "collections",
    pages: "pages",
    blog: "blog",
    cart: "panier",
  },
  es: {
    products: "productos",
    collections: "colecciones",
    pages: "paginas",
    blog: "blog",
    cart: "carrito",
  },
}

/** Localized tag path segment under a blog section (the task names them per language). */
export const tagNames: Record<string, string> = {
  en: "tag",
  tr: "etiket",
  de: "schlagwort",
  fr: "etiquette",
  es: "etiqueta",
}

export type Alternate = { lang: string; path: string }

export type PathOptions = { defaultLang: string; langs: readonly string[] }

export type ParsedPath =
  | { lang: string; section?: Section; slug?: string; tag?: string }
  | { redirect: string }
  | null

function table(lang: string): SectionTable {
  return sectionNames[lang.toLowerCase()] ?? english
}

/** Current language's tag path segment; English also backs an unknown language. */
function tagNameFor(lang: string): string {
  return tagNames[lang.toLowerCase()] ?? tagNames.en ?? "tag"
}

/** Language whose tag word is `name` (wrong-language feed), or undefined. */
function tagLanguage(name: string): string | undefined {
  const wanted = name.toLowerCase()
  return Object.keys(tagNames).find((lang) => tagNames[lang]?.toLowerCase() === wanted)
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
  // `/blog/tag/{slug}` (localized tag word) is a tag listing, not a post slug.
  if (section === "blog" && rest.length >= 3) {
    const word = rest[1] as string
    const tag = decode(rest.slice(2).join("/"))
    if (tag === null) return null
    if (word.toLowerCase() === tagNameFor(lang).toLowerCase()) {
      return { lang, section, tag }
    }
    if (tagLanguage(word)) {
      return { redirect: buildPath({ lang, section, tag }, options.defaultLang) }
    }
  }
  const slug = decode(rest.slice(1).join("/"))
  if (slug === null) return null
  return { lang, section, slug }
}

export type PathTarget = { lang: string; section?: Section; slug?: string; tag?: string }

/** Build a storefront path; slugs are always `encodeURIComponent`-encoded. */
export function buildPath(target: PathTarget, defaultLang: string): string {
  const prefix = sameLang(target.lang, defaultLang) ? "" : `/${target.lang}`
  if (!target.section) return prefix || "/"
  const name = table(target.lang)[target.section]
  if (target.tag !== undefined) {
    const word = tagNameFor(target.lang)
    return `${prefix}/${name}/${word}/${encodeURIComponent(target.tag)}`
  }
  const slug = target.slug === undefined ? "" : `/${encodeURIComponent(target.slug)}`
  return `${prefix}/${name}${slug}`
}
