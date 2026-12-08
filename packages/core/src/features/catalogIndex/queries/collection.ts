import { collectionChannels, collections, collectionTranslations } from "@openmers/db"
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../../platform"
import type { CatalogIndexCtx } from "./shared"

export type ShopCollectionLink = { name: string; slug: string }
export type ShopCollectionAlternate = { lang: string; slug: string }

export type ShopCollection = {
  publicId: string
  name: string
  description: string | null
  seoTitle: string | null
  seoDescription: string | null
  robots: string | null
  slug: string
  parent: ShopCollectionLink | null
  children: ShopCollectionLink[]
  alternates: ShopCollectionAlternate[]
}

type Translation = {
  collectionId: number
  lang: string
  name: string
  slug: string
  description: string | null
  seoTitle: string | null
  seoDescription: string | null
}

const TRANSLATION_COLUMNS = {
  collectionId: collectionTranslations.collectionId,
  lang: collectionTranslations.lang,
  name: collectionTranslations.name,
  slug: collectionTranslations.slug,
  description: collectionTranslations.description,
  seoTitle: collectionTranslations.seoTitle,
  seoDescription: collectionTranslations.seoDescription,
} as const

/** Translations of the given collections, ordered by language. */
async function translationsOf(db: Db, ids: readonly number[]): Promise<Translation[]> {
  if (ids.length === 0) return []
  return db
    .select(TRANSLATION_COLUMNS)
    .from(collectionTranslations)
    .where(inArray(collectionTranslations.collectionId, [...ids]))
    .orderBy(asc(collectionTranslations.lang))
}

/** Requested language first, then the channel default, then the first stored row (fallback). */
function pick(rows: readonly Translation[], lang: string, fallback: string) {
  return rowOf(rows, lang) ?? rowOf(rows, fallback) ?? rows[0]
}

function rowOf(rows: readonly Translation[], lang: string) {
  return rows.find((row) => row.lang === lang)
}

function link(row: Translation): ShopCollectionLink {
  return { name: row.name, slug: row.slug }
}

/**
 * Storefront collection page model. Only a collection linked to the current channel is visible; the
 * requested language falls back to the channel default language when a translation is missing.
 */
export async function getShopCollection(
  ctx: CatalogIndexCtx,
  slug: string,
): Promise<ShopCollection | null> {
  const db = ctx.platform.db
  const channelId = ctx.channel.id
  const fallback = ctx.channel.defaultLang
  const langs = [...new Set([ctx.lang, fallback])]
  const row = (
    await db
      .select({
        id: collections.id,
        publicId: collections.publicId,
        parentId: collections.parentId,
        robots: collections.robots,
      })
      .from(collections)
      .innerJoin(collectionTranslations, eq(collectionTranslations.collectionId, collections.id))
      .innerJoin(collectionChannels, eq(collectionChannels.collectionId, collections.id))
      .where(
        and(
          isNull(collections.deletedAt),
          eq(collectionChannels.channelId, channelId),
          eq(collectionTranslations.slug, slug),
          inArray(collectionTranslations.lang, langs),
        ),
      )
      .orderBy(sql`case when ${collectionTranslations.lang} = ${ctx.lang} then 0 else 1 end`)
      .limit(1)
  )[0]
  if (!row) return null

  const [translations, children, parent] = await Promise.all([
    translationsOf(db, [row.id]),
    db
      .select({ id: collections.id })
      .from(collections)
      .innerJoin(collectionChannels, eq(collectionChannels.collectionId, collections.id))
      .where(
        and(
          eq(collections.parentId, row.id),
          isNull(collections.deletedAt),
          eq(collectionChannels.channelId, channelId),
        ),
      )
      .orderBy(asc(collections.position), asc(collections.publicId)),
    row.parentId === null
      ? Promise.resolve([])
      : db
          .select({ id: collections.id })
          .from(collections)
          .innerJoin(collectionChannels, eq(collectionChannels.collectionId, collections.id))
          .where(
            and(
              eq(collections.id, row.parentId),
              isNull(collections.deletedAt),
              eq(collectionChannels.channelId, channelId),
            ),
          )
          .limit(1),
  ])

  const display = pick(translations, ctx.lang, fallback)
  if (!display) return null

  const relatedIds = [...parent.map((entry) => entry.id), ...children.map((entry) => entry.id)]
  const relatedRows = await translationsOf(db, relatedIds)
  const relatedFor = (id: number) =>
    pick(
      relatedRows.filter((entry) => entry.collectionId === id),
      ctx.lang,
      fallback,
    )

  const parentRow = parent[0] ? relatedFor(parent[0].id) : undefined
  const childRows = children
    .map((entry) => relatedFor(entry.id))
    .filter((entry): entry is Translation => entry !== undefined)

  const allowed = new Set(ctx.channel.langs)
  const alternates = [...allowed]
    .map((lang) => translations.find((entry) => entry.lang === lang))
    .filter((entry): entry is Translation => entry !== undefined)
    .map((entry) => ({ lang: entry.lang, slug: entry.slug }))

  return {
    publicId: row.publicId,
    name: display.name,
    description: display.description,
    seoTitle: display.seoTitle,
    seoDescription: display.seoDescription,
    robots: row.robots,
    slug: display.slug,
    parent: parentRow ? link(parentRow) : null,
    children: childRows.map(link),
    alternates,
  }
}

/**
 * Old collection slug -> current slug of the same collection in this channel + language. The channel
 * link and the soft-delete check are the visibility gate.
 */
export function resolveCollectionSlugQuery(input: {
  channelId: number
  lang: string
  slug: string
}): AtomicStatement {
  return sqlStatement(sql`SELECT ct.slug AS slug
    FROM slug_history sh
    JOIN collections c ON c.id = sh.entity_id AND c.deleted_at IS NULL
    JOIN collection_translations ct ON ct.collection_id = c.id AND ct.lang = sh.lang
    WHERE sh.entity_type = 'collection' AND sh.lang = ${input.lang} AND sh.slug = ${input.slug}
      AND EXISTS (SELECT 1 FROM collection_channels cc
        WHERE cc.collection_id = c.id AND cc.channel_id = ${input.channelId})
    LIMIT 1`)
}

/** `{ slug }` for a previously used collection slug, or `null` (unknown, deleted, other channel). */
export async function resolveCollectionSlug(
  ctx: CatalogIndexCtx,
  slug: string,
): Promise<{ slug: string } | null> {
  const [rows = []] = await ctx.platform.batch([
    resolveCollectionSlugQuery({ channelId: ctx.channel.id, lang: ctx.lang, slug }),
  ])
  const row = rows[0]
  return row && typeof row.slug === "string" ? { slug: row.slug } : null
}
