import { pageChannels, pages, pageTranslations } from "@openmers/db"
import { and, eq, inArray, isNull } from "drizzle-orm"
import type { Ctx } from "../../../ctx"
import { LEGAL_PAGE_ROLES, type LegalPageRole, resolveLegalPages } from "./legalRoles"

export type ShopLegalPageLink = { role: LegalPageRole; title: string; slug: string }

export type ShopLegalPageLinkCtx = Pick<Ctx, "platform" | "channel" | "lang">

type Row = { publicId: string; lang: string; title: string; slug: string }

/**
 * Published, channel-linked pages for the assigned legal roles, in role order. A role whose page is
 * missing, deleted, unpublished or not linked to the current channel is left out.
 */
export async function getShopLegalPages(ctx: ShopLegalPageLinkCtx): Promise<ShopLegalPageLink[]> {
  const mapping = await resolveLegalPages(ctx.platform.db, ctx.channel.id)
  const ids = [
    ...new Set(
      LEGAL_PAGE_ROLES.map((role) => mapping[role]).filter(
        (value): value is string => typeof value === "string",
      ),
    ),
  ]
  if (ids.length === 0) return []

  const langs = [...new Set([ctx.lang, ctx.channel.defaultLang])]
  const rows = await ctx.platform.db
    .select({
      publicId: pages.publicId,
      lang: pageTranslations.lang,
      title: pageTranslations.title,
      slug: pageTranslations.slug,
    })
    .from(pages)
    .innerJoin(pageTranslations, eq(pageTranslations.pageId, pages.id))
    .innerJoin(pageChannels, eq(pageChannels.pageId, pages.id))
    .where(
      and(
        inArray(pages.publicId, ids),
        eq(pages.status, "published"),
        isNull(pages.deletedAt),
        eq(pageChannels.channelId, ctx.channel.id),
        inArray(pageTranslations.lang, langs),
      ),
    )

  const byPage = new Map<string, Row[]>()
  for (const row of rows) {
    const list = byPage.get(row.publicId)
    if (list) list.push(row)
    else byPage.set(row.publicId, [row])
  }

  const links: ShopLegalPageLink[] = []
  for (const role of LEGAL_PAGE_ROLES) {
    const pageId = mapping[role]
    if (typeof pageId !== "string") continue
    const translations = byPage.get(pageId)
    if (!translations) continue
    const chosen =
      translations.find((row) => row.lang === ctx.lang) ??
      translations.find((row) => row.lang === ctx.channel.defaultLang) ??
      translations[0]
    if (!chosen) continue
    links.push({ role, title: chosen.title, slug: chosen.slug })
  }
  return links
}
