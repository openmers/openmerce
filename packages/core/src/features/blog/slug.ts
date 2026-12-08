import { postTranslations } from "@openmers/db"
import { and, eq, ne } from "drizzle-orm"
import type { Db } from "../../platform"
import { toSlug } from "../catalog"
import { PostError } from "./types"

const MAX_SLUG_LENGTH = 200

/** A given slug is manual only when it has non-whitespace content; missing/empty means "generate". */
export function isProvidedSlug(slug: string | undefined): slug is string {
  return typeof slug === "string" && slug.trim().length > 0
}

/** Normalize a manual slug; no suffix is added, the DB unique index maps a collision to `CONFLICT`. */
export function normalizeManualSlug(slug: string, lang: string): string {
  const normalized = toSlug(slug, lang)
  if (normalized.length === 0) throw new PostError("INVALID_INPUT", "slug is invalid")
  return normalized
}

async function isSlugTaken(
  db: Db,
  lang: string,
  slug: string,
  exceptPostId?: number,
): Promise<boolean> {
  const conditions = [eq(postTranslations.lang, lang), eq(postTranslations.slug, slug)]
  if (exceptPostId !== undefined) conditions.push(ne(postTranslations.postId, exceptPostId))
  const rows = await db
    .select({ postId: postTranslations.postId })
    .from(postTranslations)
    .where(and(...conditions))
    .limit(1)
  return rows.length > 0
}

/** Slug generated from the title (fallback `post`); a taken `(lang, slug)` gets `-2`, `-3`, ... */
export async function generateSlug(
  db: Db,
  lang: string,
  title: string,
  exceptPostId?: number,
): Promise<string> {
  const base = toSlug(title, lang) || "post"
  let candidate = base
  let number = 2
  while (await isSlugTaken(db, lang, candidate, exceptPostId)) {
    const suffix = `-${number}`
    candidate = `${base.slice(0, MAX_SLUG_LENGTH - suffix.length)}${suffix}`
    number += 1
  }
  return candidate
}

/** Create: a provided slug is normalized (collision is a DB `CONFLICT`); a missing one is generated. */
export async function resolveCreateSlug(
  db: Db,
  lang: string,
  title: string,
  slug: string | undefined,
): Promise<string> {
  return isProvidedSlug(slug) ? normalizeManualSlug(slug, lang) : generateSlug(db, lang, title)
}

/**
 * Update: a provided slug equal to the stored one is kept verbatim, any other provided slug is
 * normalized, and a missing slug keeps the stored one or is generated for a new language.
 */
export async function resolveUpdateSlug(
  db: Db,
  lang: string,
  title: string,
  slug: string | undefined,
  storedSlug: string | undefined,
  postId: number | undefined,
): Promise<string> {
  if (isProvidedSlug(slug)) {
    if (storedSlug !== undefined && slug.trim() === storedSlug) return storedSlug
    return normalizeManualSlug(slug, lang)
  }
  if (storedSlug !== undefined) return storedSlug
  return generateSlug(db, lang, title, postId)
}
