import { facets, facetValues, facetValueTranslations } from "@openmers/db"
import { eq, sql } from "drizzle-orm"
import { guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  facetValueIdByCode,
  mapFacetWriteError,
  newFacetValueChannelStatement,
  normalizeCode,
  normalizeTranslations,
  purgeCatalogListings,
} from "./statements"
import {
  auditActorOf,
  type CreateFacetValueInput,
  type FacetAdminCtx,
  FacetAdminError,
} from "./types"

/**
 * Facet value + translations + a link to the caller's channel + audit in one `atomic()`. The catalog
 * listing tag is purged afterwards; no product read model depends on a brand-new value yet.
 */
export async function createFacetValue(
  ctx: FacetAdminCtx,
  input: CreateFacetValueInput,
): Promise<{ facetCode: string; code: string }> {
  const p = ctx.platform
  const facetCode = normalizeCode(input.facetCode, "facet code")
  const code = normalizeCode(input.code, "facet value code")
  const translations = normalizeTranslations(input.translations, "facet value translations")
  const facet = (
    await p.db.select({ id: facets.id }).from(facets).where(eq(facets.code, facetCode)).limit(1)
  )[0]
  if (!facet) throw new FacetAdminError("NOT_FOUND", "facet not found")

  const facetValueId = facetValueIdByCode(facetCode, code)
  const stmts = [
    p.db
      .insert(facetValues)
      .values({ facetId: facet.id, code, createdAt: ctx.now, updatedAt: ctx.now })
      .toSQL(),
    ...translations.map((row) =>
      guardedInsertStatement(
        facetValueTranslations,
        {
          facetValueId,
          lang: row.lang,
          name: row.name,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        },
        sql`1 = 1`,
      ),
    ),
    newFacetValueChannelStatement(facetCode, code, ctx.channel.id, ctx.now),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "facet_value",
        entityPublicId: `${facetCode}:${code}`,
        channelId: ctx.channel.id,
        after: { facetCode, code, channels: [ctx.channel.id] },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
  ]

  try {
    await p.atomic(stmts)
  } catch (error) {
    mapFacetWriteError(error)
  }
  await purgeCatalogListings(p)
  return { facetCode, code }
}
