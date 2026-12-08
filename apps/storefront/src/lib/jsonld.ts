// JSON-LD for the post page. `<` is escaped so an attacker-controlled title can never close the
// surrounding <script> tag; JSON.stringify alone is not enough inside HTML.

export type ArticleInput = {
  headline: string
  description: string | null
  datePublished: number
  dateModified: number
  authorName: string | null
  lang: string
  canonicalUrl: string
}

export function articleJsonLd(input: ArticleInput): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.headline,
    description: input.description ?? undefined,
    datePublished: new Date(input.datePublished).toISOString(),
    dateModified: new Date(input.dateModified).toISOString(),
    author: { "@type": "Person", name: input.authorName ?? "Anonymous" },
    inLanguage: input.lang,
    mainEntityOfPage: { "@type": "WebPage", "@id": input.canonicalUrl },
  }
}

/** Serialize JSON-LD for an inline `<script>`; `<` becomes `\u003c`. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c")
}
