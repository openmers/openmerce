import { collections, collectionTranslations, collectionVariants } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { generateSlug } from "./slug"
import {
  collectionIdByPublicId,
  mapCollectionWriteError,
  memberProductPublicIds,
  purgeCatalogListings,
  reindexStatements,
} from "./statements"
import { auditActorOf, type CollectionAdminCtx, CollectionError } from "./types"

const MAX_NAME = 300

/**
 * Hidden copy of a collection in one `atomic()`: same parent (appended last), filters, robots and
 * manual membership; each name gets " (copy)" and a free slug. No channel links, so it is visible
 * nowhere until assigned.
 */
export async function duplicateCollection(
  ctx: CollectionAdminCtx,
  input: { publicId: string },
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const source = (
    await p.db
      .select()
      .from(collections)
      .where(and(eq(collections.publicId, input.publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!source) throw new CollectionError("NOT_FOUND", "collection not found")

  const [sourceTranslations, variants, members, positionRow] = await Promise.all([
    p.db
      .select()
      .from(collectionTranslations)
      .where(eq(collectionTranslations.collectionId, source.id)),
    p.db
      .select({ variantId: collectionVariants.variantId })
      .from(collectionVariants)
      .where(eq(collectionVariants.collectionId, source.id)),
    memberProductPublicIds(p.db, source.id),
    p.db
      .select({ max: sql<number>`coalesce(max(${collections.position}), -1)` })
      .from(collections)
      .where(
        and(
          source.parentId === null
            ? isNull(collections.parentId)
            : eq(collections.parentId, source.parentId),
          isNull(collections.deletedAt),
        ),
      ),
  ])
  const position = Number(positionRow[0]?.max ?? -1) + 1
  const translations = await Promise.all(
    sourceTranslations.map(async (row) => {
      const name = `${row.name.slice(0, MAX_NAME - 7)} (copy)`
      return { ...row, name, slug: await generateSlug(p.db, row.lang, name) }
    }),
  )

  const build = (publicId: string): AtomicStatement[] => {
    const collectionId = collectionIdByPublicId(publicId)
    return [
      p.db
        .insert(collections)
        .values({
          publicId,
          parentId: source.parentId,
          position,
          filters: source.filters,
          inheritFilters: source.inheritFilters,
          indexableFilters: source.indexableFilters,
          robots: source.robots,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      ...translations.map((row) =>
        guardedInsertStatement(
          collectionTranslations,
          {
            collectionId,
            lang: row.lang,
            name: row.name,
            slug: row.slug,
            description: row.description,
            seoTitle: row.seoTitle,
            seoDescription: row.seoDescription,
            social: row.social ?? undefined,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          sql`1 = 1`,
        ),
      ),
      ...variants.map((row) =>
        guardedInsertStatement(
          collectionVariants,
          { collectionId, variantId: row.variantId },
          sql`1 = 1`,
        ),
      ),
      ...reindexStatements(p.db, members, ctx.now, ctx.requestId),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "products:write",
          entityType: "collection",
          entityPublicId: publicId,
          channelId: ctx.channel.id,
          after: {
            publicId,
            duplicatedFrom: source.publicId,
            langs: translations.map((row) => row.lang),
            products: members,
          },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ]
  }

  try {
    const publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.collections })
    await purgeCatalogListings(p)
    return { publicId, version: 0 }
  } catch (error) {
    mapCollectionWriteError(error)
  }
}
