import {
  collectionChannels,
  collections,
  collectionTranslations,
  collectionVariants,
  productVariants,
} from "@openmers/db"
import { and, asc, eq, gt, inArray, isNull, or, type SQL, sql } from "drizzle-orm"
import { decodeCollectionCursor, encodeCollectionCursor } from "./cursor"
import type { CollectionAdminCtx, CollectionListItem } from "./types"

export type ListCollectionsInput = {
  cursor?: string
  limit?: number
  /** Root only (`null`), children of one parent, or everything (omitted). */
  parentId?: string | null
}

export const COLLECTION_PAGE_DEFAULT = 100
export const COLLECTION_PAGE_MAX = 250

export function collectionPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? COLLECTION_PAGE_DEFAULT), COLLECTION_PAGE_MAX)
}

/** Keyset page over `(position, public_id)` ascending; a parent filter keeps the tree readable. */
export async function listCollections(
  ctx: Pick<CollectionAdminCtx, "platform" | "channel" | "lang">,
  input: ListCollectionsInput = {},
): Promise<{ items: CollectionListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = collectionPageSize(input.limit)
  const filters: SQL[] = [
    isNull(collections.deletedAt),
    or(
      sql`EXISTS (SELECT 1 FROM ${collectionChannels}
        WHERE ${collectionChannels.collectionId} = ${collections.id}
          AND ${collectionChannels.channelId} = ${ctx.channel.id})`,
      sql`NOT EXISTS (SELECT 1 FROM ${collectionChannels}
        WHERE ${collectionChannels.collectionId} = ${collections.id})`,
    ) as SQL,
  ]

  if (input.parentId === null) {
    filters.push(isNull(collections.parentId))
  } else if (input.parentId !== undefined) {
    const parent = (
      await db
        .select({ id: collections.id })
        .from(collections)
        .where(eq(collections.publicId, input.parentId))
        .limit(1)
    )[0]
    if (!parent) return { items: [], nextCursor: null }
    filters.push(eq(collections.parentId, parent.id))
  }
  if (input.cursor) {
    const cursor = decodeCollectionCursor(input.cursor)
    const after = gt(collections.position, cursor.position)
    const tie = and(
      eq(collections.position, cursor.position),
      gt(collections.publicId, cursor.publicId),
    )
    filters.push(or(after, tie) as SQL)
  }

  const rows = await db
    .select({
      id: collections.id,
      publicId: collections.publicId,
      version: collections.version,
      parentId: collections.parentId,
      position: collections.position,
      createdAt: collections.createdAt,
      updatedAt: collections.updatedAt,
      productCount: sql<number>`(
        SELECT count(DISTINCT ${productVariants.productId})
        FROM ${collectionVariants}
        JOIN ${productVariants} ON ${productVariants.id} = ${collectionVariants.variantId}
        WHERE ${collectionVariants.collectionId} = ${collections.id}
      )`,
    })
    .from(collections)
    .where(and(...filters))
    .orderBy(asc(collections.position), asc(collections.publicId))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const ids = page.map((row) => row.id)
  const [translations, parents] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select({
            collectionId: collectionTranslations.collectionId,
            lang: collectionTranslations.lang,
            name: collectionTranslations.name,
            slug: collectionTranslations.slug,
          })
          .from(collectionTranslations)
          .where(inArray(collectionTranslations.collectionId, ids))
          .orderBy(asc(collectionTranslations.lang)),
    page.some((row) => row.parentId !== null)
      ? db
          .select({ id: collections.id, publicId: collections.publicId })
          .from(collections)
          .where(
            inArray(
              collections.id,
              page.map((row) => row.parentId).filter((id): id is number => id !== null),
            ),
          )
      : [],
  ])
  const parentById = new Map(parents.map((row) => [row.id, row.publicId]))

  const items = page.map((row) => {
    const forCollection = translations.filter((entry) => entry.collectionId === row.id)
    const chosen = forCollection.find((entry) => entry.lang === ctx.lang) ?? forCollection[0]
    return {
      publicId: row.publicId,
      version: row.version,
      parentId: row.parentId === null ? null : (parentById.get(row.parentId) ?? null),
      position: row.position,
      name: chosen?.name ?? "",
      slug: chosen?.slug ?? "",
      productCount: Number(row.productCount),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  })
  const last = page.at(-1)
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCollectionCursor(last) : null,
  }
}
