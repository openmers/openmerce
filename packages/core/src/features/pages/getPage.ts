import { channels, pageChannels, pages, pageTranslations } from "@openmers/db"
import { and, asc, eq, isNull } from "drizzle-orm"
import type { PageAdminCtx, PageDetail, PageStatus } from "./types"

/** Normalized admin read: page, translations and channels. */
export async function getPage(
  ctx: Pick<PageAdminCtx, "platform">,
  publicId: string,
): Promise<PageDetail | null> {
  const db = ctx.platform.db
  const row = (
    await db
      .select()
      .from(pages)
      .where(and(eq(pages.publicId, publicId), isNull(pages.deletedAt)))
      .limit(1)
  )[0]
  if (!row) return null

  const [translations, channelRows] = await Promise.all([
    db
      .select({
        lang: pageTranslations.lang,
        title: pageTranslations.title,
        slug: pageTranslations.slug,
        bodyMd: pageTranslations.bodyMd,
        seoTitle: pageTranslations.seoTitle,
        seoDescription: pageTranslations.seoDescription,
      })
      .from(pageTranslations)
      .where(eq(pageTranslations.pageId, row.id))
      .orderBy(asc(pageTranslations.lang)),
    db
      .select({ publicId: channels.publicId })
      .from(pageChannels)
      .innerJoin(channels, eq(channels.id, pageChannels.channelId))
      .where(eq(pageChannels.pageId, row.id))
      .orderBy(asc(channels.id)),
  ])

  return {
    publicId: row.publicId,
    version: row.version,
    status: row.status as PageStatus,
    robots: row.robots,
    translations: translations.map((entry) => ({
      lang: entry.lang,
      title: entry.title,
      slug: entry.slug,
      bodyMd: entry.bodyMd,
      seoTitle: entry.seoTitle ?? null,
      seoDescription: entry.seoDescription ?? null,
    })),
    channelIds: channelRows.map((entry) => entry.publicId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
