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
import { and, asc, eq, gt, inArray, isNull, lte, type SQL } from "drizzle-orm"
import { type CatalogIndexCtx, CatalogIndexError } from "./shared"
import {
  alternatesOf,
  COLLECTION_COLS,
  PAGE_COLS,
  POST_COLS,
  type SitemapAlternate,
} from "./sitemapAlternates"

export type { SitemapAlternate }

export type SitemapType = "products" | "collections" | "pages" | "posts"
export type SitemapItem = { slug: string; lastmod: number; alternates: SitemapAlternate[] }
export type SitemapPage = { items: SitemapItem[]; nextCursor: string | null }

export const SITEMAP_DEFAULT = 1000
export const SITEMAP_MAX = 1000

type Row = { id: number }

/** Opaque-ish cursor: the last record's integer id (variant id for products). */
function decodeCursor(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  if (!/^\d{1,15}$/.test(value)) throw new CatalogIndexError("INVALID_INPUT", "invalid cursor")
  return Number(value)
}

function size(limit: number | undefined): number {
  return Math.min(Math.max(1, Math.trunc(limit ?? SITEMAP_DEFAULT)), SITEMAP_MAX)
}

/** Channel languages only; the sitemap never advertises a language the channel does not serve. */
function channelLangs(ctx: CatalogIndexCtx): string[] {
  return [...ctx.channel.langs]
}

/** Requested language must be served by the channel (otherwise the caller asked for nothing). */
function checkedLang(ctx: CatalogIndexCtx, lang: string): string {
  if (!ctx.channel.langs.includes(lang)) {
    throw new CatalogIndexError("INVALID_INPUT", "channel does not offer this language")
  }
  return lang
}

/** Trim the `limit + 1` probe row and derive the next cursor from the last retained record. */
function paginate<T extends Row>(rows: T[], limit: number, cursorOf: (row: T) => number) {
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return { page, nextCursor: rows.length > limit && last ? String(cursorOf(last)) : null }
}

async function productItems(
  ctx: CatalogIndexCtx,
  lang: string,
  cursor: number | undefined,
  limit: number,
) {
  const db = ctx.platform.db
  const rows = await db
    .select({
      id: catalogIndex.variantId,
      productId: catalogIndex.productId,
      slug: catalogIndex.slug,
      lastmod: catalogIndex.createdAt,
    })
    .from(catalogIndex)
    .where(
      and(
        eq(catalogIndex.channelId, ctx.channel.id),
        eq(catalogIndex.lang, lang),
        eq(catalogIndex.groupFirst, true),
        cursor === undefined ? undefined : gt(catalogIndex.variantId, cursor),
      ),
    )
    .orderBy(asc(catalogIndex.variantId))
    .limit(limit + 1)
  const { page, nextCursor } = paginate(rows, limit, (row) => row.id)
  const ids = [...new Set(page.map((row) => row.productId))]
  const altRows =
    ids.length === 0
      ? []
      : await db
          .select({
            id: catalogIndex.productId,
            lang: catalogIndex.lang,
            slug: catalogIndex.slug,
          })
          .from(catalogIndex)
          .where(
            and(
              eq(catalogIndex.channelId, ctx.channel.id),
              eq(catalogIndex.groupFirst, true),
              inArray(catalogIndex.productId, ids),
              inArray(catalogIndex.lang, channelLangs(ctx)),
            ),
          )
          .orderBy(asc(catalogIndex.lang))
  const alternates = new Map<number, SitemapAlternate[]>()
  for (const row of altRows) {
    const list = alternates.get(row.id) ?? []
    list.push({ lang: row.lang, slug: row.slug })
    alternates.set(row.id, list)
  }
  const items: SitemapItem[] = page.map((row) => ({
    slug: row.slug,
    lastmod: row.lastmod ?? 0,
    alternates: alternates.get(row.productId) ?? [],
  }))
  return { items, nextCursor }
}

/** One sitemap page per type, ordered by integer id; visibility follows the storefront reads. */
export async function sitemap(
  ctx: CatalogIndexCtx,
  input: { type: SitemapType; lang: string; cursor?: string; limit?: number },
  now = Date.now(),
): Promise<SitemapPage> {
  const db = ctx.platform.db
  const lang = checkedLang(ctx, input.lang)
  const limit = size(input.limit)
  const after = decodeCursor(input.cursor)

  if (input.type === "products") return productItems(ctx, lang, after, limit)

  if (input.type === "collections") {
    const rows = await db
      .select({
        id: collections.id,
        slug: collectionTranslations.slug,
        lastmod: collections.updatedAt,
      })
      .from(collections)
      .innerJoin(collectionTranslations, eq(collectionTranslations.collectionId, collections.id))
      .innerJoin(collectionChannels, eq(collectionChannels.collectionId, collections.id))
      .where(
        and(
          isNull(collections.deletedAt),
          eq(collectionChannels.channelId, ctx.channel.id),
          eq(collectionTranslations.lang, lang),
          after === undefined ? undefined : gt(collections.id, after),
        ),
      )
      .orderBy(asc(collections.id))
      .limit(limit + 1)
    const { page, nextCursor } = paginate(rows, limit, (row) => row.id)
    const alternates = await alternatesOf(
      db,
      COLLECTION_COLS,
      page.map((row) => row.id),
      channelLangs(ctx),
    )
    return {
      items: page.map((row) => ({
        slug: row.slug,
        lastmod: row.lastmod ?? 0,
        alternates: alternates.get(row.id) ?? [],
      })),
      nextCursor,
    }
  }

  if (input.type === "pages") {
    const rows = await db
      .select({ id: pages.id, slug: pageTranslations.slug, lastmod: pages.updatedAt })
      .from(pages)
      .innerJoin(pageTranslations, eq(pageTranslations.pageId, pages.id))
      .innerJoin(pageChannels, eq(pageChannels.pageId, pages.id))
      .where(
        and(
          isNull(pages.deletedAt),
          eq(pages.status, "published"),
          eq(pageChannels.channelId, ctx.channel.id),
          eq(pageTranslations.lang, lang),
          after === undefined ? undefined : gt(pages.id, after),
        ),
      )
      .orderBy(asc(pages.id))
      .limit(limit + 1)
    const { page, nextCursor } = paginate(rows, limit, (row) => row.id)
    const alternates = await alternatesOf(
      db,
      PAGE_COLS,
      page.map((row) => row.id),
      channelLangs(ctx),
    )
    return {
      items: page.map((row) => ({
        slug: row.slug,
        lastmod: row.lastmod ?? 0,
        alternates: alternates.get(row.id) ?? [],
      })),
      nextCursor,
    }
  }

  const filters: (SQL | undefined)[] = [
    isNull(posts.deletedAt),
    eq(posts.status, "published"),
    lte(posts.publishedAt, now),
    eq(postChannels.channelId, ctx.channel.id),
    eq(postTranslations.lang, lang),
    after === undefined ? undefined : gt(posts.id, after),
  ]
  const rows = await db
    .select({ id: posts.id, slug: postTranslations.slug, lastmod: posts.updatedAt })
    .from(posts)
    .innerJoin(postTranslations, eq(postTranslations.postId, posts.id))
    .innerJoin(postChannels, eq(postChannels.postId, posts.id))
    .where(and(...filters))
    .orderBy(asc(posts.id))
    .limit(limit + 1)
  const { page, nextCursor } = paginate(rows, limit, (row) => row.id)
  const alternates = await alternatesOf(
    db,
    POST_COLS,
    page.map((row) => row.id),
    channelLangs(ctx),
  )
  return {
    items: page.map((row) => ({
      slug: row.slug,
      lastmod: row.lastmod ?? 0,
      alternates: alternates.get(row.id) ?? [],
    })),
    nextCursor,
  }
}
