export type Section = "products" | "collections" | "pages" | "blog"

// Mirrors `apps/storefront/src/lib/routes.ts`: the channel default language is prefix-less; other
// channel languages live under `/{lang}/`. Unknown languages fall back to English section names.
const SECTION_NAMES: Record<string, Record<Section, string>> = {
  en: { products: "products", collections: "collections", pages: "pages", blog: "blog" },
  tr: { products: "urunler", collections: "koleksiyonlar", pages: "sayfalar", blog: "blog" },
  de: { products: "produkte", collections: "kollektionen", pages: "seiten", blog: "blog" },
  fr: { products: "produits", collections: "collections", pages: "pages", blog: "blog" },
  es: { products: "productos", collections: "colecciones", pages: "paginas", blog: "blog" },
}

function sectionName(lang: string, section: Section): string {
  const names = SECTION_NAMES[lang.toLowerCase()] ?? SECTION_NAMES.en
  return names?.[section] ?? section
}

/** Storefront path for a resolved (lang, slug); the slug is always URI-encoded. */
export function hrefOf(lang: string, section: Section, slug: string, defaultLang: string): string {
  const prefix = lang.toLowerCase() === defaultLang.toLowerCase() ? "" : `/${lang}`
  return `${prefix}/${sectionName(lang, section)}/${encodeURIComponent(slug)}`
}
