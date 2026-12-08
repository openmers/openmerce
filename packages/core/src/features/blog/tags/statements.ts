import { postTags } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import { PostTagError, type PostTagTranslationInput } from "./types"

/** Validates a tag translation set: non-empty rows and one row per language. */
export function normalizeTranslations(
  input: readonly PostTagTranslationInput[],
): PostTagTranslationInput[] {
  if (input.length === 0) {
    throw new PostTagError("INVALID_INPUT", "tag needs at least one translation")
  }
  const seen = new Set<string>()
  return input.map((row) => {
    const lang = row.lang.trim()
    const name = row.name.trim()
    if (lang.length === 0 || name.length === 0) {
      throw new PostTagError("INVALID_INPUT", "a translation has an empty lang or name")
    }
    if (seen.has(lang)) throw new PostTagError("INVALID_INPUT", `duplicate tag language: ${lang}`)
    seen.add(lang)
    return { ...row, lang, name }
  })
}

export function tagIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${postTags.id} FROM ${postTags} WHERE ${postTags.publicId} = ${publicId})`
}

export function tagVersionGuard(publicId: string, version: number): SQL {
  return sql`EXISTS (SELECT 1 FROM ${postTags}
    WHERE ${postTags.publicId} = ${publicId}
      AND ${postTags.version} = ${version}
      AND ${postTags.deletedAt} IS NULL)`
}

/** Maps SQLite constraint errors on the tag tables to expected errors; others are rethrown. */
export function mapTagWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /post_tag_translations/i.test(message)) {
    throw new PostTagError("CONFLICT", "tag slug is already used")
  }
  throw error
}
