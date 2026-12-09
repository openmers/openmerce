import {
  catalogIndex,
  collectionChannels,
  collections,
  collectionTranslations,
  pageChannels,
  pages,
  pageTranslations,
  postChannels,
  posts,
  postTranslations,
} from "@openmers/db"
import { and, eq, inArray, isNull, lte } from "drizzle-orm"
import type { Db } from "../../../../platform"

/** Same union as the navigation table check constraint; kept local so the read model does not depend on menus. */
export type MenuTargetType = "url" | "collection" | "product" | "page" | "post"

export type SlugRow = { publicId: string; lang: string; slug: string }
export type IdSet = Record<MenuTargetType, Set<string>>

/** Requested language first, then the channel default; one row per target public id. */
function pickRows(rows: readonly SlugRow[], lang: string, fallback: string): Map<string, SlugRow> {
  const out = new Map<string, SlugRow>()
  for (const row of rows) {
    const current = out.get(row.publicId)
    if (!current) {
      out.set(row.publicId, row)
      continue
    }
    if (current.lang !== lang && row.lang === lang) out.set(row.publicId, row)
    else if (current.lang !== lang && current.lang !== fallback && row.lang === fallback)
      out.set(row.publicId, row)
  }
  return out
}

/** Target ids per type; only non-url targets are resolved. */
export function collectIds(rows: readonly { targetType: MenuTargetType; target: string }[]): IdSet {
  const ids: IdSet = {
    url: new Set(),
    collection: new Set(),
    product: new Set(),
    page: new Set(),
    post: new Set(),
  }
  for (const row of rows) {
    if (row.targetType !== "url") ids[row.targetType].add(row.target)
  }
  return ids
}

/**
 * One query per non-url target type, independent of item count. The channel link, published status
 * and soft-delete check are the visibility gate, so a missing row means the target is dropped.
 */
export async function resolveTargets(
  db: Db,
  ids: IdSet,
  channelId: number,
  langs: string[],
  lang: string,
  fallback: string,
  now: number,
): Promise<Record<MenuTargetType, Map<string, SlugRow>>> {
  const resolved: Record<MenuTargetType, Map<string, SlugRow>> = {
    url: new Map(),
    collection: new Map(),
    product: new Map(),
    page: new Map(),
    post: new Map(),
  }

  if (ids.collection.size > 0) {
    const rows = await db
      .select({
        publicId: collections.publicId,
        lang: collectionTranslations.lang,
        slug: collectionTranslations.slug,
      })
      .from(collections)
      .innerJoin(collectionTranslations, eq(collectionTranslations.collectionId, collections.id))
      .innerJoin(collectionChannels, eq(collectionChannels.collectionId, collections.id))
      .where(
        and(
          inArray(collections.publicId, [...ids.collection]),
          isNull(collections.deletedAt),
          eq(collectionChannels.channelId, channelId),
          inArray(collectionTranslations.lang, langs),
        ),
      )
    resolved.collection = pickRows(rows, lang, fallback)
  }

  if (ids.product.size > 0) {
    const rows = await db
      .select({
        publicId: catalogIndex.productPublicId,
        lang: catalogIndex.lang,
        slug: catalogIndex.slug,
      })
      .from(catalogIndex)
      .where(
        and(
          inArray(catalogIndex.productPublicId, [...ids.product]),
          eq(catalogIndex.channelId, channelId),
          eq(catalogIndex.groupFirst, true),
          inArray(catalogIndex.lang, langs),
        ),
      )
    resolved.product = pickRows(rows, lang, fallback)
  }

  if (ids.page.size > 0) {
    const rows = await db
      .select({
        publicId: pages.publicId,
        lang: pageTranslations.lang,
        slug: pageTranslations.slug,
      })
      .from(pages)
      .innerJoin(pageTranslations, eq(pageTranslations.pageId, pages.id))
      .innerJoin(pageChannels, eq(pageChannels.pageId, pages.id))
      .where(
        and(
          inArray(pages.publicId, [...ids.page]),
          isNull(pages.deletedAt),
          eq(pages.status, "published"),
          eq(pageChannels.channelId, channelId),
          inArray(pageTranslations.lang, langs),
        ),
      )
    resolved.page = pickRows(rows, lang, fallback)
  }

  if (ids.post.size > 0) {
    const rows = await db
      .select({
        publicId: posts.publicId,
        lang: postTranslations.lang,
        slug: postTranslations.slug,
      })
      .from(posts)
      .innerJoin(postTranslations, eq(postTranslations.postId, posts.id))
      .innerJoin(postChannels, eq(postChannels.postId, posts.id))
      .where(
        and(
          inArray(posts.publicId, [...ids.post]),
          isNull(posts.deletedAt),
          eq(posts.status, "published"),
          lte(posts.publishedAt, now),
          eq(postChannels.channelId, channelId),
          inArray(postTranslations.lang, langs),
        ),
      )
    resolved.post = pickRows(rows, lang, fallback)
  }

  return resolved
}
