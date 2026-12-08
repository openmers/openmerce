import { collectionTranslations, pageTranslations, postTranslations } from "@openmers/db"
import { and, asc, inArray } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"
import type { Db } from "../../../platform"

export type SitemapAlternate = { lang: string; slug: string }

type TranslationCols = {
  table: SQLiteTable
  id: SQLiteColumn
  lang: SQLiteColumn
  slug: SQLiteColumn
}

/** Language versions per record id, restricted to the channel languages. */
export async function alternatesOf(
  db: Db,
  cols: TranslationCols,
  ids: readonly number[],
  langs: readonly string[],
): Promise<Map<number, SitemapAlternate[]>> {
  const out = new Map<number, SitemapAlternate[]>()
  if (ids.length === 0) return out
  const rows = (await db
    .select({ id: cols.id, lang: cols.lang, slug: cols.slug })
    .from(cols.table)
    .where(and(inArray(cols.id, [...ids]), inArray(cols.lang, [...langs])))
    .orderBy(asc(cols.lang))) as { id: number; lang: string; slug: string }[]
  for (const row of rows) {
    const list = out.get(row.id) ?? []
    list.push({ lang: row.lang, slug: row.slug })
    out.set(row.id, list)
  }
  return out
}

export const COLLECTION_COLS: TranslationCols = {
  table: collectionTranslations,
  id: collectionTranslations.collectionId,
  lang: collectionTranslations.lang,
  slug: collectionTranslations.slug,
}
export const PAGE_COLS: TranslationCols = {
  table: pageTranslations,
  id: pageTranslations.pageId,
  lang: pageTranslations.lang,
  slug: pageTranslations.slug,
}
export const POST_COLS: TranslationCols = {
  table: postTranslations,
  id: postTranslations.postId,
  lang: postTranslations.lang,
  slug: postTranslations.slug,
}
