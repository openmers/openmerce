import { pageTranslations } from "@openmers/db"
import { and, eq, ne } from "drizzle-orm"
import type { Db } from "../../platform"
import { toSlug } from "../catalog"
import { PageError } from "./types"

const MAX_SLUG_LENGTH = 200

/** A given slug is manual only when it has non-whitespace content; missing/empty means "generate". */
export function isProvidedSlug(slug: string | undefined): slug is string {
  return typeof slug === "string" && slug.trim().length > 0
}

/** Normalize a manual slug; no suffix is added, the DB unique index maps a collision to `CONFLICT`. */
export function normalizeManualSlug(slug: string, lang: string): string {
  const normalized = toSlug(slug, lang)
  if (normalized.length === 0) throw new PageError("INVALID_INPUT", "slug is invalid")
  return normalized
}

async function isSlugTaken(
  db: Db,
  lang: string,
  slug: string,
  exceptPageId?: number,
): Promise<boolean> {
  const conditions = [eq(pageTranslations.lang, lang), eq(pageTranslations.slug, slug)]
  // An updated page's own rows are deleted in the same batch, so they are not a collision.
  if (exceptPageId !== undefined) conditions.push(ne(pageTranslations.pageId, exceptPageId))
  const rows = await db
    .select({ pageId: pageTranslations.pageId })
    .from(pageTranslations)
    .where(and(...conditions))
    .limit(1)
  return rows.length > 0
}

/**
 * Slug generated from the title (fallback `page`); a taken `(lang, slug)` gets the smallest free
 * `-2`, `-3`, ... suffix. The base is trimmed so the suffix stays within 200 characters.
 */
export async function generateSlug(
  db: Db,
  lang: string,
  title: string,
  exceptPageId?: number,
): Promise<string> {
  const base = toSlug(title, lang) || "page"
  let candidate = base
  let number = 2
  while (await isSlugTaken(db, lang, candidate, exceptPageId)) {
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
 * Update: a provided slug equal to the stored one is kept verbatim (existing URLs never change),
 * any other provided slug is normalized (collision is a DB `CONFLICT`), and a missing slug keeps the
 * stored one or is generated when that language has no stored row yet.
 */
export async function resolveUpdateSlug(
  db: Db,
  lang: string,
  title: string,
  slug: string | undefined,
  storedSlug: string | undefined,
  pageId: number | undefined,
): Promise<string> {
  if (isProvidedSlug(slug)) {
    if (storedSlug !== undefined && slug.trim() === storedSlug) return storedSlug
    return normalizeManualSlug(slug, lang)
  }
  if (storedSlug !== undefined) return storedSlug
  return generateSlug(db, lang, title, pageId)
}
