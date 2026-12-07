import slugify from "slugify"

// Manual slug separators that are not letters: `. _ / \ | , ; : +`.
const WORD_SEPARATORS = /[._/\\|,;:+]+/g
// Keep letters, combining marks, numbers, spaces and hyphens; the library drops the rest.
const KEEP = /[^\p{L}\p{M}\p{N}\s-]+/gu

/** Primary language subtag (`tr-TR` -> `tr`); slugify has locale maps for some of them. */
function primarySubtag(lang: string): string {
  return (lang.toLowerCase().split(/[-_]/)[0] ?? "").trim()
}

/**
 * URL slug from a title: separators become spaces, letters/marks/numbers are kept, the result is
 * lowercased, de-duplicated to single `-`, trimmed and limited to 200 characters.
 */
export function toSlug(input: string, lang: string): string {
  const spaced = input.replace(WORD_SEPARATORS, " ")
  const slug = slugify(spaced, {
    lower: true,
    trim: true,
    locale: primarySubtag(lang),
    remove: KEEP,
  })
  return slug
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200)
    .replace(/-+$/, "")
}
