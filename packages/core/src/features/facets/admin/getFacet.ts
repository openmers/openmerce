import {
  channels,
  facetChannels,
  facets,
  facetTranslations,
  facetValueChannels,
  facetValues,
  facetValueTranslations,
} from "@openmers/db"
import { asc, eq, inArray } from "drizzle-orm"
import type { FacetAdminCtx, FacetDetail, FacetValueDetail } from "./types"

/** Normalized admin read: facet, its translations, channels and values with their own translations. */
export async function getFacet(
  ctx: Pick<FacetAdminCtx, "platform">,
  code: string,
): Promise<FacetDetail | null> {
  const db = ctx.platform.db
  const row = (await db.select().from(facets).where(eq(facets.code, code)).limit(1))[0]
  if (!row) return null

  const [translations, channelRows, valueRows] = await Promise.all([
    db
      .select({ lang: facetTranslations.lang, name: facetTranslations.name })
      .from(facetTranslations)
      .where(eq(facetTranslations.facetId, row.id))
      .orderBy(asc(facetTranslations.lang)),
    db
      .select({ publicId: channels.publicId })
      .from(facetChannels)
      .innerJoin(channels, eq(channels.id, facetChannels.channelId))
      .where(eq(facetChannels.facetId, row.id))
      .orderBy(asc(channels.id)),
    db
      .select({
        id: facetValues.id,
        code: facetValues.code,
        createdAt: facetValues.createdAt,
        updatedAt: facetValues.updatedAt,
      })
      .from(facetValues)
      .where(eq(facetValues.facetId, row.id))
      .orderBy(asc(facetValues.code)),
  ])

  const valueIds = valueRows.map((value) => value.id)
  const [valueTranslations, valueChannels] = await Promise.all([
    valueIds.length === 0
      ? []
      : db
          .select({
            key: facetValueTranslations.facetValueId,
            lang: facetValueTranslations.lang,
            name: facetValueTranslations.name,
          })
          .from(facetValueTranslations)
          .where(inArray(facetValueTranslations.facetValueId, valueIds))
          .orderBy(asc(facetValueTranslations.lang)),
    valueIds.length === 0
      ? []
      : db
          .select({
            key: facetValueChannels.facetValueId,
            publicId: channels.publicId,
          })
          .from(facetValueChannels)
          .innerJoin(channels, eq(channels.id, facetValueChannels.channelId))
          .where(inArray(facetValueChannels.facetValueId, valueIds))
          .orderBy(asc(channels.id)),
  ])

  const values: FacetValueDetail[] = valueRows.map((value) => ({
    code: value.code,
    translations: valueTranslations
      .filter((t) => t.key === value.id)
      .map((t) => ({ lang: t.lang, name: t.name })),
    channelIds: valueChannels.filter((c) => c.key === value.id).map((c) => c.publicId),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  }))

  return {
    code: row.code,
    private: row.private,
    translations: translations.map((t) => ({ lang: t.lang, name: t.name })),
    channelIds: channelRows.map((channel) => channel.publicId),
    values,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
