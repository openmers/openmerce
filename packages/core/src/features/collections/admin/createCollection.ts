import { collections, collectionTranslations } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { resolveCreateSlug } from "./slug"
import {
  assertManualFilters,
  collectionIdByPublicId,
  depthOf,
  MAX_DEPTH,
  mapCollectionWriteError,
  newCollectionChannelStatement,
  normalizeTranslations,
  purgeCatalogListings,
} from "./statements"
import {
  auditActorOf,
  type CollectionAdminCtx,
  CollectionError,
  type CreateCollectionInput,
} from "./types"

/** Sibling position when the caller did not give one. */
async function nextPosition(db: CollectionAdminCtx["platform"]["db"], parentId: number | null) {
  const rows = await db
    .select({ max: sql<number>`coalesce(max(${collections.position}), -1)` })
    .from(collections)
    .where(
      parentId === null
        ? and(isNull(collections.parentId), isNull(collections.deletedAt))
        : and(eq(collections.parentId, parentId), isNull(collections.deletedAt)),
    )
  return Number(rows[0]?.max ?? -1) + 1
}

/** Validates the parent, its depth and the default position before any write. */
async function resolveParent(ctx: CollectionAdminCtx, parentPublicId: string | null | undefined) {
  if (parentPublicId === null || parentPublicId === undefined) {
    return { parentId: null, position: await nextPosition(ctx.platform.db, null) }
  }
  const parent = (
    await ctx.platform.db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.publicId, parentPublicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!parent) throw new CollectionError("INVALID_INPUT", "parent collection not found")
  if ((await depthOf(ctx.platform.db, parent.id)) >= MAX_DEPTH) {
    throw new CollectionError("INVALID_INPUT", `collections nest at most ${MAX_DEPTH} levels`)
  }
  return { parentId: parent.id, position: await nextPosition(ctx.platform.db, parent.id) }
}

/**
 * Collection + translations + channel links + audit in one `atomic()`. A new record joins the caller's
 * channel and the default channel; no product read model depends on it yet.
 */
export async function createCollection(
  ctx: CollectionAdminCtx,
  input: CreateCollectionInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  assertManualFilters(input.filters)
  const translations = normalizeTranslations(input.translations)
  const parent = await resolveParent(ctx, input.parentId)
  const position = input.position ?? parent.position
  if (position < 0) throw new CollectionError("INVALID_INPUT", "position cannot be negative")

  const resolved = await Promise.all(
    translations.map(async (translation) => ({
      ...translation,
      slug: await resolveCreateSlug(p.db, translation.lang, translation.name, translation.slug),
    })),
  )

  const build = (publicId: string): AtomicStatement[] => {
    const collectionId = collectionIdByPublicId(publicId)
    return [
      p.db
        .insert(collections)
        .values({
          publicId,
          parentId: parent.parentId,
          position,
          filters: null,
          inheritFilters: input.inheritFilters ?? true,
          robots: input.robots ?? null,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      ...resolved.map((translation) =>
        guardedInsertStatement(
          collectionTranslations,
          {
            collectionId,
            lang: translation.lang,
            name: translation.name,
            slug: translation.slug,
            description: translation.description ?? null,
            seoTitle: translation.seoTitle ?? null,
            seoDescription: translation.seoDescription ?? null,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          sql`1 = 1`,
        ),
      ),
      newCollectionChannelStatement(publicId, ctx.channel.id, ctx.now),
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
            parentId: input.parentId ?? null,
            langs: resolved.map((translation) => translation.lang),
          },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ]
  }

  try {
    let publicId = input.publicId
    if (publicId) {
      await p.atomic(build(publicId))
    } else {
      publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.collections })
    }
    await purgeCatalogListings(p)
    return { publicId, version: 0 }
  } catch (error) {
    mapCollectionWriteError(error)
  }
}
