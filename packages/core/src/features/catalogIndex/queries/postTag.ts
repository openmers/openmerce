import { postChannels, posts, postTagLinks, postTags, postTagTranslations } from "@openmers/db"
import { and, asc, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, sqlStatement } from "../../../platform"
import { pickTranslation } from "./post"
import type { CatalogIndexCtx } from "./shared"

export type ShopPostTagAlternate = { lang: string; slug: string }

export type ShopPostTagDetail = {
  publicId: string
  name: string
  slug: string
  alternates: ShopPostTagAlternate[]
}

/**
 * Tag heading for a tag that has at least one published, dated post in the current channel; the
 * requested language falls back to the channel default. Unknown tag 404.
 */
export async function getShopPostTag(
  ctx: CatalogIndexCtx,
  slug: string,
  now = Date.now(),
): Promise<ShopPostTagDetail | null> {
  const db = ctx.platform.db
  const fallback = ctx.channel.defaultLang
  const row = (
    await db
      .select({ id: postTags.id, publicId: postTags.publicId })
      .from(postTags)
      .innerJoin(postTagTranslations, eq(postTagTranslations.tagId, postTags.id))
      .where(
        and(
          isNull(postTags.deletedAt),
          eq(postTagTranslations.slug, slug),
          sql`EXISTS (SELECT 1 FROM ${postTagLinks}
            JOIN ${posts} ON ${posts.id} = ${postTagLinks.postId}
            JOIN ${postChannels} ON ${postChannels.postId} = ${posts.id}
            WHERE ${postTagLinks.tagId} = ${postTags.id}
              AND ${posts.deletedAt} IS NULL
              AND ${posts.status} = 'published'
              AND ${posts.publishedAt} <= ${now}
              AND ${postChannels.channelId} = ${ctx.channel.id})`,
        ),
      )
      .limit(1)
  )[0]
  if (!row) return null

  const translations = await db
    .select({
      lang: postTagTranslations.lang,
      name: postTagTranslations.name,
      slug: postTagTranslations.slug,
    })
    .from(postTagTranslations)
    .where(eq(postTagTranslations.tagId, row.id))
    .orderBy(asc(postTagTranslations.lang))
  const display = pickTranslation(translations, ctx.lang, fallback)
  if (!display) return null

  const allowed = new Set(ctx.channel.langs)
  const alternates = [...allowed]
    .map((lang) => translations.find((entry) => entry.lang === lang))
    .filter((entry): entry is (typeof translations)[number] => entry !== undefined)
    .map((entry) => ({ lang: entry.lang, slug: entry.slug }))

  return { publicId: row.publicId, name: display.name, slug: display.slug, alternates }
}

/** Old post slug -> current slug of a published, dated post in this channel + language. */
export function resolvePostSlugQuery(input: {
  channelId: number
  lang: string
  slug: string
  now: number
}): AtomicStatement {
  return sqlStatement(sql`SELECT pt.slug AS slug
    FROM slug_history sh
    JOIN posts p ON p.id = sh.entity_id AND p.deleted_at IS NULL AND p.status = 'published'
    JOIN post_translations pt ON pt.post_id = p.id AND pt.lang = sh.lang
    WHERE sh.entity_type = 'post' AND sh.lang = ${input.lang} AND sh.slug = ${input.slug}
      AND p.published_at IS NOT NULL AND p.published_at <= ${input.now}
      AND EXISTS (SELECT 1 FROM post_channels pc
        WHERE pc.post_id = p.id AND pc.channel_id = ${input.channelId})
    LIMIT 1`)
}

/** Old tag slug -> current slug; tags are global so no channel gate is needed. */
export function resolvePostTagSlugQuery(input: { lang: string; slug: string }): AtomicStatement {
  return sqlStatement(sql`SELECT tt.slug AS slug
    FROM slug_history sh
    JOIN post_tags t ON t.id = sh.entity_id AND t.deleted_at IS NULL
    JOIN post_tag_translations tt ON tt.tag_id = t.id AND tt.lang = sh.lang
    WHERE sh.entity_type = 'post_tag' AND sh.lang = ${input.lang} AND sh.slug = ${input.slug}
    LIMIT 1`)
}

/** `{ slug }` for a previously used post slug, or `null`. */
export async function resolvePostSlug(
  ctx: CatalogIndexCtx,
  slug: string,
  now = Date.now(),
): Promise<{ slug: string } | null> {
  const [rows = []] = await ctx.platform.batch([
    resolvePostSlugQuery({ channelId: ctx.channel.id, lang: ctx.lang, slug, now }),
  ])
  const row = rows[0]
  return row && typeof row.slug === "string" ? { slug: row.slug } : null
}

/** `{ slug }` for a previously used tag slug, or `null`. */
export async function resolvePostTagSlug(
  ctx: CatalogIndexCtx,
  slug: string,
): Promise<{ slug: string } | null> {
  const [rows = []] = await ctx.platform.batch([resolvePostTagSlugQuery({ lang: ctx.lang, slug })])
  const row = rows[0]
  return row && typeof row.slug === "string" ? { slug: row.slug } : null
}
