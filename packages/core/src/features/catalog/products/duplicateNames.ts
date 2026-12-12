import { productTranslations, productVariants } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import type { Db } from "../../../platform"

const MAX_LENGTH = 200

/** `-copy`, `-copy-2`, `-copy-3`, ...; the base is trimmed so the suffix stays within 200 characters. */
function copyCandidate(base: string, attempt: number): string {
  const suffix = attempt === 1 ? "-copy" : `-copy-${attempt}`
  return `${base.slice(0, MAX_LENGTH - suffix.length)}${suffix}`
}

/**
 * Smallest free candidate. `reserved` holds `key + candidate` values picked earlier in the same copy
 * (two variants, or channel overrides of one language); the DB unique index stays the last gate.
 */
async function firstFree(
  base: string,
  key: string,
  reserved: Set<string>,
  taken: (candidate: string) => Promise<boolean>,
): Promise<string> {
  let attempt = 1
  let candidate = copyCandidate(base, attempt)
  while (reserved.has(key + candidate) || (await taken(candidate))) {
    attempt += 1
    candidate = copyCandidate(base, attempt)
  }
  reserved.add(key + candidate)
  return candidate
}

/** Smallest free copy slug in the language. */
export function copySlug(db: Db, lang: string, slug: string, reserved: Set<string>) {
  return firstFree(slug, `${lang}\n`, reserved, async (candidate) => {
    const rows = await db
      .select({ id: productTranslations.id })
      .from(productTranslations)
      .where(and(eq(productTranslations.lang, lang), eq(productTranslations.slug, candidate)))
      .limit(1)
    return rows.length > 0
  })
}

/** Smallest free copy SKU among live variants; a deleted variant's SKU can be reused. */
export function copySku(db: Db, sku: string, reserved: Set<string>) {
  return firstFree(sku, "", reserved, async (candidate) => {
    const rows = await db
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(and(eq(productVariants.sku, candidate), isNull(productVariants.deletedAt)))
      .limit(1)
    return rows.length > 0
  })
}
