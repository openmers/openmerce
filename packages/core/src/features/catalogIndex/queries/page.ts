import { pageChannels, pages, pageTranslations } from "@openmers/db"
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, type Db, sqlStatement } from "../../../platform"
import type { CatalogIndexCtx } from "./shared"

export type ShopPageAlternate = { lang: string; slug: string }

export type ShopPage = {
  publicId: string
  title: string
  bodyMd: string
  seoTitle: string | null
  seoDescription: string | null
  robots: string | null
  slug: string
  alternates: ShopPageAlternate[]
}

type Translation = {
  pageId: number
  lang: string
  title: string
  slug: string
  bodyMd: string
  seoTitle: string | null
  seoDescription: string | null
}

const TRANSLATION_COLUMNS = {
  pageId: pageTranslations.pageId,
  lang: pageTranslations.lang,
  title: pageTranslations.title,
  slug: pageTranslations.slug,
  bodyMd: pageTranslations.bodyMd,
  seoTitle: pageTranslations.seoTitle,
  seoDescription: pageTranslations.seoDescription,
} as const

async function translationsOf(db: Db, id: number): Promise<Translation[]> {
  return db
    .select(TRANSLATION_COLUMNS)
    .from(pageTranslations)
    .where(eq(pageTranslations.pageId, id))
    .orderBy(asc(pageTranslations.lang))
}

/** Requested language first, then the channel default, then the first stored row (fallback). */
function pick(rows: readonly Translation[], lang: string, fallback: string) {
  return (
    rows.find((row) => row.lang === lang) ?? rows.find((row) => row.lang === fallback) ?? rows[0]
  )
}

/**
 * Storefront page model. Only a published page linked to the current channel is visible; the requested
 * language falls back to the channel default when a translation is missing.
 */
export async function getShopPage(ctx: CatalogIndexCtx, slug: string): Promise<ShopPage | null> {
  const db = ctx.platform.db
  const channelId = ctx.channel.id
  const fallback = ctx.channel.defaultLang
  const langs = [...new Set([ctx.lang, fallback])]
  const row = (
    await db
      .select({ id: pages.id, publicId: pages.publicId, robots: pages.robots })
      .from(pages)
      .innerJoin(pageTranslations, eq(pageTranslations.pageId, pages.id))
      .innerJoin(pageChannels, eq(pageChannels.pageId, pages.id))
      .where(
        and(
          isNull(pages.deletedAt),
          eq(pages.status, "published"),
          eq(pageChannels.channelId, channelId),
          eq(pageTranslations.slug, slug),
          inArray(pageTranslations.lang, langs),
        ),
      )
      .orderBy(sql`case when ${pageTranslations.lang} = ${ctx.lang} then 0 else 1 end`)
      .limit(1)
  )[0]
  if (!row) return null

  const translations = await translationsOf(db, row.id)
  const display = pick(translations, ctx.lang, fallback)
  if (!display) return null

  const allowed = new Set(ctx.channel.langs)
  const alternates = [...allowed]
    .map((lang) => translations.find((entry) => entry.lang === lang))
    .filter((entry): entry is Translation => entry !== undefined)
    .map((entry) => ({ lang: entry.lang, slug: entry.slug }))

  return {
    publicId: row.publicId,
    title: display.title,
    bodyMd: display.bodyMd,
    seoTitle: display.seoTitle,
    seoDescription: display.seoDescription,
    robots: row.robots,
    slug: display.slug,
    alternates,
  }
}

/**
 * Old page slug -> current slug of the same published page in this channel + language. The channel
 * link, published status and soft-delete check are the visibility gate.
 */
export function resolvePageSlugQuery(input: {
  channelId: number
  lang: string
  slug: string
}): AtomicStatement {
  return sqlStatement(sql`SELECT pt.slug AS slug
    FROM slug_history sh
    JOIN pages p ON p.id = sh.entity_id AND p.deleted_at IS NULL AND p.status = 'published'
    JOIN page_translations pt ON pt.page_id = p.id AND pt.lang = sh.lang
    WHERE sh.entity_type = 'page' AND sh.lang = ${input.lang} AND sh.slug = ${input.slug}
      AND EXISTS (SELECT 1 FROM page_channels pc
        WHERE pc.page_id = p.id AND pc.channel_id = ${input.channelId})
    LIMIT 1`)
}

/** `{ slug }` for a previously used page slug, or `null` (unknown, draft, deleted, other channel). */
export async function resolvePageSlug(
  ctx: CatalogIndexCtx,
  slug: string,
): Promise<{ slug: string } | null> {
  const [rows = []] = await ctx.platform.batch([
    resolvePageSlugQuery({ channelId: ctx.channel.id, lang: ctx.lang, slug }),
  ])
  const row = rows[0]
  return row && typeof row.slug === "string" ? { slug: row.slug } : null
}
