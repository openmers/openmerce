import { productTranslations } from "@openmers/db"
import { and, eq, ne } from "drizzle-orm"
import type { Db } from "../../../platform"
import { toSlug } from "../slug"
import { CatalogError, type ProductTranslationInput } from "./types"

const MAX_SLUG_LENGTH = 200

/** A given slug is manual only when it has non-whitespace content; missing/empty means "generate". */
export function isProvidedSlug(slug: string | undefined): slug is string {
  return typeof slug === "string" && slug.trim().length > 0
}

/** Normalize a manual slug; no suffix is added, the DB unique index maps a collision to `CONFLICT`. */
export function normalizeManualSlug(slug: string, lang: string): string {
  const normalized = toSlug(slug, lang)
  if (normalized.length === 0) throw new CatalogError("INVALID_INPUT", "slug geçersiz")
  return normalized
}

async function isSlugTaken(
  db: Db,
  lang: string,
  slug: string,
  exceptProductId?: number,
): Promise<boolean> {
  const conditions = [eq(productTranslations.lang, lang), eq(productTranslations.slug, slug)]
  // An updated product's own rows are deleted in the same batch, so they are not a collision.
  if (exceptProductId !== undefined) {
    conditions.push(ne(productTranslations.productId, exceptProductId))
  }
  const rows = await db
    .select({ id: productTranslations.id })
    .from(productTranslations)
    .where(and(...conditions))
    .limit(1)
  return rows.length > 0
}

/**
 * Slug generated from the name (fallback `product`); a taken `(lang, slug)` gets the smallest free
 * `-2`, `-3`, ... suffix. The base is trimmed so the suffix stays within 200 characters.
 */
export async function generateSlug(
  db: Db,
  lang: string,
  name: string,
  exceptProductId?: number,
): Promise<string> {
  const base = toSlug(name, lang) || "product"
  let candidate = base
  let number = 2
  while (await isSlugTaken(db, lang, candidate, exceptProductId)) {
    const suffix = `-${number}`
    candidate = `${base.slice(0, MAX_SLUG_LENGTH - suffix.length)}${suffix}`
    number += 1
  }
  return candidate
}

/** Create: each translation gets a slug (manual -> normalized, missing -> generated). */
export async function resolveCreateTranslations(
  db: Db,
  translations: readonly ProductTranslationInput[],
): Promise<Array<ProductTranslationInput & { slug: string }>> {
  return Promise.all(
    translations.map(async (translation) => ({
      ...translation,
      slug: await resolveCreateSlug(db, translation.lang, translation.name, translation.slug),
    })),
  )
}

/** Update: resolve a payload against the product's stored slugs (missing -> keep/generate). */
export async function resolveUpdateTranslations(
  db: Db,
  translations: readonly ProductTranslationInput[],
  stored: ReadonlyMap<string, string>,
  productId: number | undefined,
): Promise<Array<ProductTranslationInput & { slug: string }>> {
  return Promise.all(
    translations.map(async (translation) => ({
      ...translation,
      slug: await resolveUpdateSlug(
        db,
        translation.lang,
        translation.name,
        translation.slug,
        stored.get(translation.lang),
        productId,
      ),
    })),
  )
}

/** Create: a provided slug is normalized (collision is a DB `CONFLICT`); a missing one is generated. */
export async function resolveCreateSlug(
  db: Db,
  lang: string,
  name: string,
  slug: string | undefined,
): Promise<string> {
  return isProvidedSlug(slug) ? normalizeManualSlug(slug, lang) : generateSlug(db, lang, name)
}

/**
 * Update: a provided slug equal to the stored one is kept verbatim (existing URLs never change),
 * any other provided slug is normalized (collision is a DB `CONFLICT`), and a missing slug keeps the
 * stored one or is generated when that language has no stored row yet.
 */
export async function resolveUpdateSlug(
  db: Db,
  lang: string,
  name: string,
  slug: string | undefined,
  storedSlug: string | undefined,
  productId: number | undefined,
): Promise<string> {
  if (isProvidedSlug(slug)) {
    if (storedSlug !== undefined && slug.trim() === storedSlug) return storedSlug
    return normalizeManualSlug(slug, lang)
  }
  if (storedSlug !== undefined) return storedSlug
  return generateSlug(db, lang, name, productId)
}
