import { collections, collectionTranslations, slugHistory } from "@openmers/db"
import { and, eq, isNull, type SQL, sql } from "drizzle-orm"
import {
  type AtomicStatement,
  affected,
  guardedInsertStatement,
  sqlStatement,
} from "../../../platform"
import { auditStatement } from "../../audit"
import { resolveUpdateSlug } from "./slug"
import {
  assertManualFilters,
  collectionIdByPublicId,
  collectionVersionGuard,
  mapCollectionWriteError,
  memberProductPublicIds,
  normalizeTranslations,
  purgeCatalogListings,
  reindexStatements,
} from "./statements"
import {
  auditActorOf,
  type CollectionAdminCtx,
  CollectionError,
  type CollectionTranslationInput,
  type UpdateCollectionInput,
} from "./types"

/** Old slug superseded by a new one; re-recording refreshes its timestamp. */
function historyUpsert(
  publicId: string,
  lang: string,
  slug: string,
  now: number,
  guard: SQL,
): AtomicStatement {
  return sqlStatement(sql`INSERT INTO ${slugHistory} (entity_type, entity_id, lang, slug, created_at)
    SELECT 'collection', (SELECT ${collections.id} FROM ${collections} WHERE ${collections.publicId} = ${publicId}),
      ${lang}, ${slug}, ${now}
    WHERE ${guard}
    ON CONFLICT (entity_type, lang, slug) DO UPDATE SET created_at = excluded.created_at`)
}

/** A slug that is current again is not a redirect source: drop this collection's row for it. */
function historyDelete(publicId: string, lang: string, slug: string, guard: SQL): AtomicStatement {
  return sqlStatement(sql`DELETE FROM ${slugHistory}
    WHERE entity_type = 'collection'
      AND entity_id = (SELECT ${collections.id} FROM ${collections} WHERE ${collections.publicId} = ${publicId})
      AND lang = ${lang} AND slug = ${slug}
      AND ${guard}`)
}

/**
 * Versioned update, mirroring products: translation/audit/outbox writes carry the old-version guard and
 * the version-bumping `UPDATE` is last. Affected member products are reindexed because a collection's
 * name, slug and visibility reach their read model.
 */
export async function updateCollection(
  ctx: CollectionAdminCtx,
  input: UpdateCollectionInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  assertManualFilters(input.filters)
  const next = input.version + 1
  const guard = collectionVersionGuard(input.publicId, input.version)
  const row = (
    await p.db
      .select()
      .from(collections)
      .where(and(eq(collections.publicId, input.publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new CollectionError("NOT_FOUND", "collection not found")

  const patch: Partial<typeof collections.$inferInsert> = {}
  if (input.patch.robots !== undefined) patch.robots = input.patch.robots
  if (input.patch.inheritFilters !== undefined) patch.inheritFilters = input.patch.inheritFilters
  const translations =
    input.translations !== undefined ? normalizeTranslations(input.translations) : null

  const stmts: AtomicStatement[] = []
  const affectedProducts =
    translations !== null || Object.keys(patch).length > 0
      ? await memberProductPublicIds(p.db, row.id)
      : []

  let resolved: Array<CollectionTranslationInput & { slug: string }> | undefined
  let storedSlugs: Map<string, string> | undefined
  if (translations) {
    const stored = await p.db
      .select({ lang: collectionTranslations.lang, slug: collectionTranslations.slug })
      .from(collectionTranslations)
      .where(eq(collectionTranslations.collectionId, row.id))
    storedSlugs = new Map(stored.map((entry) => [entry.lang, entry.slug]))
    resolved = await Promise.all(
      translations.map(async (translation) => ({
        ...translation,
        slug: await resolveUpdateSlug(
          p.db,
          translation.lang,
          translation.name,
          translation.slug,
          storedSlugs?.get(translation.lang),
          row.id,
        ),
      })),
    )
  }

  if (resolved) {
    stmts.push(
      p.db
        .delete(collectionTranslations)
        .where(
          sql`${collectionTranslations.collectionId} = ${collectionIdByPublicId(input.publicId)} AND ${guard}`,
        )
        .toSQL(),
      ...resolved.map((translation) =>
        guardedInsertStatement(
          collectionTranslations,
          {
            collectionId: collectionIdByPublicId(input.publicId),
            lang: translation.lang,
            name: translation.name,
            slug: translation.slug,
            description: translation.description ?? null,
            seoTitle: translation.seoTitle ?? null,
            seoDescription: translation.seoDescription ?? null,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          guard,
        ),
      ),
    )
    for (const translation of resolved) {
      const oldSlug = storedSlugs?.get(translation.lang)
      if (oldSlug === undefined || oldSlug === translation.slug) continue
      stmts.push(historyUpsert(input.publicId, translation.lang, oldSlug, ctx.now, guard))
      stmts.push(historyDelete(input.publicId, translation.lang, translation.slug, guard))
    }
  }

  stmts.push(
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "collection",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: {
          publicId: input.publicId,
          version: next,
          fields: Object.keys(patch),
          translations: translations !== null,
        },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    ...reindexStatements(p.db, affectedProducts, ctx.now, ctx.requestId, guard),
    p.db
      .update(collections)
      .set({ ...patch, version: sql`${collections.version} + 1`, updatedAt: ctx.now })
      .where(
        and(
          eq(collections.publicId, input.publicId),
          eq(collections.version, input.version),
          isNull(collections.deletedAt),
        ),
      )
      .toSQL(),
  )

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new CollectionError("CONFLICT", "collection was changed by another request")
    }
  } catch (error) {
    if (error instanceof CollectionError) throw error
    mapCollectionWriteError(error)
  }
  await purgeCatalogListings(p)
  return { publicId: input.publicId, version: next }
}
