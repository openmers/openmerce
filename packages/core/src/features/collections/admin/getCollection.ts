import {
  channels,
  collectionChannels,
  collections,
  collectionTranslations,
  collectionVariants,
  products,
  productVariants,
} from "@openmers/db"
import { and, asc, eq, isNull } from "drizzle-orm"
import type { CollectionAdminCtx, CollectionDetail } from "./types"

/** Normalized admin read: collection, translations, channels, parent and member product ids. */
export async function getCollection(
  ctx: Pick<CollectionAdminCtx, "platform">,
  publicId: string,
): Promise<CollectionDetail | null> {
  const db = ctx.platform.db
  const row = (
    await db
      .select()
      .from(collections)
      .where(and(eq(collections.publicId, publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!row) return null

  const [translations, channelRows, parentRow, memberRows] = await Promise.all([
    db
      .select({
        lang: collectionTranslations.lang,
        name: collectionTranslations.name,
        slug: collectionTranslations.slug,
        description: collectionTranslations.description,
        seoTitle: collectionTranslations.seoTitle,
        seoDescription: collectionTranslations.seoDescription,
      })
      .from(collectionTranslations)
      .where(eq(collectionTranslations.collectionId, row.id))
      .orderBy(asc(collectionTranslations.lang)),
    db
      .select({ publicId: channels.publicId })
      .from(collectionChannels)
      .innerJoin(channels, eq(channels.id, collectionChannels.channelId))
      .where(eq(collectionChannels.collectionId, row.id))
      .orderBy(asc(channels.id)),
    row.parentId === null
      ? Promise.resolve([])
      : db
          .select({ publicId: collections.publicId })
          .from(collections)
          .where(eq(collections.id, row.parentId))
          .limit(1),
    db
      .selectDistinct({ publicId: products.publicId })
      .from(collectionVariants)
      .innerJoin(productVariants, eq(productVariants.id, collectionVariants.variantId))
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(eq(collectionVariants.collectionId, row.id))
      .orderBy(asc(products.publicId)),
  ])

  return {
    publicId: row.publicId,
    version: row.version,
    parentId: parentRow[0]?.publicId ?? null,
    position: row.position,
    inheritFilters: row.inheritFilters,
    robots: row.robots,
    translations: translations.map((entry) => ({
      lang: entry.lang,
      name: entry.name,
      slug: entry.slug,
      description: entry.description ?? null,
      seoTitle: entry.seoTitle ?? null,
      seoDescription: entry.seoDescription ?? null,
    })),
    channelIds: channelRows.map((entry) => entry.publicId),
    // Membership is per variant; the admin picker works with products.
    productPublicIds: memberRows.map((entry) => entry.publicId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
