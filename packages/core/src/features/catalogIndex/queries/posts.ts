import {
  media,
  postChannels,
  posts,
  postTagLinks,
  postTags,
  postTagTranslations,
  postTranslations,
} from "@openmers/db"
import { and, asc, eq, inArray, isNull, lt, lte, or, type SQL, sql } from "drizzle-orm"
import { pickTranslation, type ShopCover, type ShopPostTag, shopCoverOf } from "./post"
import type { CatalogIndexCtx } from "./shared"

export type ShopPostListItem = {
  title: string
  excerpt: string | null
  slug: string
  publishedAt: number
  tags: ShopPostTag[]
  cover: ShopCover | null
}

export type ShopPostList = { items: ShopPostListItem[]; nextCursor: string | null }

export const POST_LIST_DEFAULT = 20
export const POST_LIST_MAX = 100

const CURSOR_SHAPE = /^(\d{1,15}):(\d{1,15})$/

/** Opaque cursor over `(published_at, id)` descending. */
export function encodePostCursor(publishedAt: number, id: number): string {
  return `${publishedAt}:${id}`
}

function decodePostCursor(value: string): { publishedAt: number; id: number } {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) return { publishedAt: Number.MAX_SAFE_INTEGER, id: Number.MAX_SAFE_INTEGER }
  return { publishedAt: Number(match[1]), id: Number(match[2]) }
}

function tagFilter(tag: string): SQL {
  return sql`EXISTS (SELECT 1 FROM ${postTagLinks}
    JOIN ${postTagTranslations} ON ${postTagTranslations.tagId} = ${postTagLinks.tagId}
    JOIN ${postTags} ON ${postTags.id} = ${postTagLinks.tagId}
    WHERE ${postTagLinks.postId} = ${posts.id}
      AND ${postTagTranslations.slug} = ${tag}
      AND ${postTags.deletedAt} IS NULL)`
}

/** Newest-first published posts in the current channel, optionally filtered by tag slug. */
export async function listShopPosts(
  ctx: CatalogIndexCtx,
  input: { tag?: string; cursor?: string; limit?: number } = {},
  now = Date.now(),
): Promise<ShopPostList> {
  const db = ctx.platform.db
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? POST_LIST_DEFAULT)), POST_LIST_MAX)
  const fallback = ctx.channel.defaultLang
  const langs = [...new Set([ctx.lang, fallback])]
  const filters: SQL[] = [
    isNull(posts.deletedAt),
    eq(posts.status, "published"),
    lte(posts.publishedAt, now),
    sql`EXISTS (SELECT 1 FROM ${postChannels}
      WHERE ${postChannels.postId} = ${posts.id}
        AND ${postChannels.channelId} = ${ctx.channel.id})`,
  ]
  if (input.tag) filters.push(tagFilter(input.tag))
  if (input.cursor) {
    const cursor = decodePostCursor(input.cursor)
    filters.push(
      or(
        lt(posts.publishedAt, cursor.publishedAt),
        and(eq(posts.publishedAt, cursor.publishedAt), sql`${posts.id} < ${cursor.id}`),
      ) as SQL,
    )
  }

  const rows = await db
    .select({
      id: posts.id,
      publishedAt: posts.publishedAt,
      coverKey: media.key,
      coverWidth: media.width,
      coverHeight: media.height,
      coverSizes: media.sizes,
    })
    .from(posts)
    .leftJoin(media, eq(media.id, posts.coverMediaId))
    .where(and(...filters))
    .orderBy(sql`${posts.publishedAt} DESC`, sql`${posts.id} DESC`)
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const ids = page.map((row) => row.id)

  const [translations, tagRows] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select({
            postId: postTranslations.postId,
            lang: postTranslations.lang,
            title: postTranslations.title,
            slug: postTranslations.slug,
            excerpt: postTranslations.excerpt,
          })
          .from(postTranslations)
          .where(and(inArray(postTranslations.postId, ids), inArray(postTranslations.lang, langs)))
          .orderBy(asc(postTranslations.lang)),
    ids.length === 0
      ? []
      : db
          .select({
            postId: postTagLinks.postId,
            tagId: postTags.id,
            lang: postTagTranslations.lang,
            name: postTagTranslations.name,
            slug: postTagTranslations.slug,
          })
          .from(postTagLinks)
          .innerJoin(postTags, eq(postTags.id, postTagLinks.tagId))
          .innerJoin(postTagTranslations, eq(postTagTranslations.tagId, postTags.id))
          .where(and(inArray(postTagLinks.postId, ids), isNull(postTags.deletedAt)))
          .orderBy(asc(postTags.id), asc(postTagTranslations.lang)),
  ])

  const items: ShopPostListItem[] = []
  for (const row of page) {
    const chosen = pickTranslation(
      translations.filter((entry) => entry.postId === row.id),
      ctx.lang,
      fallback,
    )
    if (!chosen || row.publishedAt === null) continue
    const tagGroups = new Map<number, typeof tagRows>()
    for (const tag of tagRows) {
      if (tag.postId !== row.id) continue
      const list = tagGroups.get(tag.tagId) ?? []
      list.push(tag)
      tagGroups.set(tag.tagId, list)
    }
    const tags: ShopPostTag[] = []
    for (const list of tagGroups.values()) {
      const tag = pickTranslation(list, ctx.lang, fallback)
      if (tag) tags.push({ name: tag.name, slug: tag.slug })
    }
    items.push({
      title: chosen.title,
      excerpt: chosen.excerpt,
      slug: chosen.slug,
      publishedAt: row.publishedAt,
      tags,
      cover: shopCoverOf(ctx.platform.storage, row, chosen.title),
    })
  }
  const last = page.at(-1)
  return {
    items,
    nextCursor:
      rows.length > limit && last && last.publishedAt !== null
        ? encodePostCursor(last.publishedAt, last.id)
        : null,
  }
}
