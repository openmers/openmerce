import {
  channels,
  collectionChannels,
  collections,
  collectionTranslations,
  collectionVariants,
  products,
  productVariants,
} from "@openmers/db"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import { effectiveVariantIds } from "./effectiveMembership"
import { loadFilterNodes } from "./filterNodes"
import { inheritedAncestorIds } from "./resolveFilters"
import type { CollectionAdminCtx, CollectionDetail } from "./types"

/** Products behind the given variant ids, ordered by public id. */
async function productsOfVariants(
  db: CollectionAdminCtx["platform"]["db"],
  variantIds: readonly number[],
): Promise<string[]> {
  if (variantIds.length === 0) return []
  const rows = await db
    .selectDistinct({ publicId: products.publicId })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(inArray(productVariants.id, [...variantIds]))
    .orderBy(asc(products.publicId))
  return rows.map((entry) => entry.publicId)
}

/** Normalized admin read: collection, translations, channels, parent and effective member products. */
export async function getCollection(
  ctx: Pick<CollectionAdminCtx, "platform" | "lang">,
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

  const nodes = await loadFilterNodes(db, [row.id])
  const node = nodes.get(row.id)
  const scopedIds = [row.id, ...(node ? nodes.keys() : [])].filter(
    (id, index, all) => all.indexOf(id) === index,
  )
  const memberRows =
    node === undefined
      ? []
      : await db
          .select({
            collectionId: collectionVariants.collectionId,
            variantId: collectionVariants.variantId,
          })
          .from(collectionVariants)
          .where(inArray(collectionVariants.collectionId, scopedIds))
  const members = new Map<number, Set<number>>()
  for (const entry of memberRows) {
    const set = members.get(entry.collectionId) ?? new Set<number>()
    set.add(entry.variantId)
    members.set(entry.collectionId, set)
  }
  const effective = node ? effectiveVariantIds(node, members, nodes) : new Set<number>()
  const ancestorIds = node ? inheritedAncestorIds(node, nodes) : []

  const [
    translations,
    channelRows,
    parentRow,
    productPublicIds,
    ancestorRows,
    ancestorTranslations,
  ] = await Promise.all([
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
    productsOfVariants(db, [...effective]),
    ancestorIds.length === 0
      ? Promise.resolve([])
      : db
          .select({ id: collections.id, publicId: collections.publicId })
          .from(collections)
          .where(inArray(collections.id, ancestorIds)),
    ancestorIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            collectionId: collectionTranslations.collectionId,
            lang: collectionTranslations.lang,
            name: collectionTranslations.name,
          })
          .from(collectionTranslations)
          .where(inArray(collectionTranslations.collectionId, ancestorIds))
          .orderBy(asc(collectionTranslations.lang)),
  ])

  const ancestorPublicId = new Map(ancestorRows.map((entry) => [entry.id, entry.publicId]))
  const inheritedFilters = ancestorIds.map((id) => {
    const names = ancestorTranslations.filter((entry) => entry.collectionId === id)
    const chosen = names.find((entry) => entry.lang === ctx.lang) ?? names[0]
    return {
      publicId: ancestorPublicId.get(id) ?? String(id),
      name: chosen?.name ?? "",
      filters: [...(nodes.get(id)?.filters ?? [])],
    }
  })

  return {
    publicId: row.publicId,
    version: row.version,
    parentId: parentRow[0]?.publicId ?? null,
    position: row.position,
    inheritFilters: row.inheritFilters,
    inheritedFilters,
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
    productPublicIds,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
