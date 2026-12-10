import {
  media,
  postChannels,
  posts,
  postTagLinks,
  postTags,
  postTagTranslations,
  postTranslations,
} from "@openmers/db"
import { and, asc, eq, inArray, isNull, lte, sql } from "drizzle-orm"
import type { Db, Storage } from "../../../platform"
import { imageView } from "../../media"
import type { CatalogIndexCtx } from "./shared"

export type ShopPostTag = { name: string; slug: string }
export type ShopPostAlternate = { lang: string; slug: string }
export type ShopCover = { url: string; alt: string }

/** Joined cover columns; `coverKey` is `null` when the post has no cover. */
export type ShopCoverColumns = {
  coverKey: string | null
  coverWidth: number | null
  coverHeight: number | null
  coverSizes: number[] | null
}

/** Stored cover ref → ready URL; the alt falls back to the post title in the displayed language. */
export function shopCoverOf(
  storage: Pick<Storage, "url">,
  row: ShopCoverColumns,
  alt: string,
): ShopCover | null {
  if (row.coverKey === null) return null
  return {
    url: imageView(storage, {
      key: row.coverKey,
      width: row.coverWidth,
      height: row.coverHeight,
      sizes: row.coverSizes ?? [],
    }).url,
    alt,
  }
}

export type ShopPost = {
  publicId: string
  title: string
  excerpt: string | null
  bodyMd: string
  seoTitle: string | null
  seoDescription: string | null
  robots: string | null
  slug: string
  authorName: string | null
  publishedAt: number
  updatedAt: number
  tags: ShopPostTag[]
  alternates: ShopPostAlternate[]
  cover: ShopCover | null
}

type Translation = {
  lang: string
  title: string
  slug: string
  excerpt: string | null
  bodyMd: string
  seoTitle: string | null
  seoDescription: string | null
}

const TRANSLATION_COLUMNS = {
  lang: postTranslations.lang,
  title: postTranslations.title,
  slug: postTranslations.slug,
  excerpt: postTranslations.excerpt,
  bodyMd: postTranslations.bodyMd,
  seoTitle: postTranslations.seoTitle,
  seoDescription: postTranslations.seoDescription,
} as const

/** Requested language first, then the channel default, then the first stored row (fallback). */
export function pickTranslation<T extends { lang: string }>(
  rows: readonly T[],
  lang: string,
  fallback: string,
): T | undefined {
  return (
    rows.find((row) => row.lang === lang) ?? rows.find((row) => row.lang === fallback) ?? rows[0]
  )
}

/** Tags of one post with the requested language's name and slug, ordered by tag id. */
export async function tagsOfPost(
  db: Db,
  postId: number,
  lang: string,
  fallback: string,
): Promise<ShopPostTag[]> {
  const rows = await db
    .select({
      tagId: postTags.id,
      lang: postTagTranslations.lang,
      name: postTagTranslations.name,
      slug: postTagTranslations.slug,
    })
    .from(postTagLinks)
    .innerJoin(postTags, eq(postTags.id, postTagLinks.tagId))
    .innerJoin(postTagTranslations, eq(postTagTranslations.tagId, postTags.id))
    .where(and(eq(postTagLinks.postId, postId), isNull(postTags.deletedAt)))
    .orderBy(asc(postTags.id), asc(postTagTranslations.lang))
  const byTag = new Map<number, typeof rows>()
  for (const row of rows) {
    const list = byTag.get(row.tagId) ?? []
    list.push(row)
    byTag.set(row.tagId, list)
  }
  const tags: ShopPostTag[] = []
  for (const list of byTag.values()) {
    const chosen = pickTranslation(list, lang, fallback)
    if (chosen) tags.push({ name: chosen.name, slug: chosen.slug })
  }
  return tags
}

/**
 * Storefront post model. Only a published post, dated at or before now and linked to the current
 * channel, is visible; the requested language falls back to the channel default.
 */
export async function getShopPost(
  ctx: CatalogIndexCtx,
  slug: string,
  now = Date.now(),
): Promise<ShopPost | null> {
  const db = ctx.platform.db
  const fallback = ctx.channel.defaultLang
  const langs = [...new Set([ctx.lang, fallback])]
  const row = (
    await db
      .select({
        id: posts.id,
        publicId: posts.publicId,
        robots: posts.robots,
        authorName: posts.authorName,
        publishedAt: posts.publishedAt,
        updatedAt: posts.updatedAt,
        coverKey: media.key,
        coverWidth: media.width,
        coverHeight: media.height,
        coverSizes: media.sizes,
      })
      .from(posts)
      .innerJoin(postTranslations, eq(postTranslations.postId, posts.id))
      .innerJoin(postChannels, eq(postChannels.postId, posts.id))
      .leftJoin(media, eq(media.id, posts.coverMediaId))
      .where(
        and(
          isNull(posts.deletedAt),
          eq(posts.status, "published"),
          lte(posts.publishedAt, now),
          eq(postChannels.channelId, ctx.channel.id),
          eq(postTranslations.slug, slug),
          inArray(postTranslations.lang, langs),
        ),
      )
      .orderBy(sql`case when ${postTranslations.lang} = ${ctx.lang} then 0 else 1 end`)
      .limit(1)
  )[0]
  if (!row || row.publishedAt === null) return null

  const translations = await db
    .select(TRANSLATION_COLUMNS)
    .from(postTranslations)
    .where(eq(postTranslations.postId, row.id))
    .orderBy(asc(postTranslations.lang))
  const display = pickTranslation(translations, ctx.lang, fallback)
  if (!display) return null

  const allowed = new Set(ctx.channel.langs)
  const alternates = [...allowed]
    .map((lang) => translations.find((entry) => entry.lang === lang))
    .filter((entry): entry is Translation => entry !== undefined)
    .map((entry) => ({ lang: entry.lang, slug: entry.slug }))

  return {
    publicId: row.publicId,
    title: display.title,
    excerpt: display.excerpt,
    bodyMd: display.bodyMd,
    seoTitle: display.seoTitle,
    seoDescription: display.seoDescription,
    robots: row.robots,
    slug: display.slug,
    authorName: row.authorName,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    tags: await tagsOfPost(db, row.id, ctx.lang, fallback),
    alternates,
    cover: shopCoverOf(ctx.platform.storage, row, display.title),
  }
}
