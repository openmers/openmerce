import { postTagTranslations } from "@openmers/db"
import { and, eq, ne } from "drizzle-orm"
import type { Db } from "../../../platform"
import { toSlug } from "../../catalog"
import { PostTagError } from "./types"

const MAX_SLUG_LENGTH = 200

export function isProvidedSlug(slug: string | undefined): slug is string {
  return typeof slug === "string" && slug.trim().length > 0
}

export function normalizeManualSlug(slug: string, lang: string): string {
  const normalized = toSlug(slug, lang)
  if (normalized.length === 0) throw new PostTagError("INVALID_INPUT", "slug is invalid")
  return normalized
}

async function isSlugTaken(
  db: Db,
  lang: string,
  slug: string,
  exceptTagId?: number,
): Promise<boolean> {
  const conditions = [eq(postTagTranslations.lang, lang), eq(postTagTranslations.slug, slug)]
  if (exceptTagId !== undefined) conditions.push(ne(postTagTranslations.tagId, exceptTagId))
  const rows = await db
    .select({ tagId: postTagTranslations.tagId })
    .from(postTagTranslations)
    .where(and(...conditions))
    .limit(1)
  return rows.length > 0
}

/** Slug generated from the tag name (fallback `tag`); a taken `(lang, slug)` gets `-2`, `-3`, ... */
export async function generateSlug(
  db: Db,
  lang: string,
  name: string,
  exceptTagId?: number,
): Promise<string> {
  const base = toSlug(name, lang) || "tag"
  let candidate = base
  let number = 2
  while (await isSlugTaken(db, lang, candidate, exceptTagId)) {
    const suffix = `-${number}`
    candidate = `${base.slice(0, MAX_SLUG_LENGTH - suffix.length)}${suffix}`
    number += 1
  }
  return candidate
}

export async function resolveCreateSlug(
  db: Db,
  lang: string,
  name: string,
  slug: string | undefined,
): Promise<string> {
  return isProvidedSlug(slug) ? normalizeManualSlug(slug, lang) : generateSlug(db, lang, name)
}

export async function resolveUpdateSlug(
  db: Db,
  lang: string,
  name: string,
  slug: string | undefined,
  storedSlug: string | undefined,
  tagId: number | undefined,
): Promise<string> {
  if (isProvidedSlug(slug)) {
    if (storedSlug !== undefined && slug.trim() === storedSlug) return storedSlug
    return normalizeManualSlug(slug, lang)
  }
  if (storedSlug !== undefined) return storedSlug
  return generateSlug(db, lang, name, tagId)
}
