import {
  facetChannels,
  facets,
  facetTranslations,
  facetValueChannels,
  facetValues,
  facetValueTranslations,
  productFacetValues,
  variantFacetValues,
} from "@openmers/db"
import { eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected, type Db } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  facetExistsGuard,
  facetReferenceCount,
  mapFacetWriteError,
  normalizeCode,
  purgeCatalogListings,
} from "./statements"
import { auditActorOf, type FacetAdminCtx, FacetAdminError } from "./types"

async function classifyDeleteMiss(db: Db, code: string): Promise<never> {
  const row = (
    await db.select({ id: facets.id }).from(facets).where(eq(facets.code, code)).limit(1)
  )[0]
  if (!row) throw new FacetAdminError("NOT_FOUND", "facet not found")
  if ((await facetReferenceCount(db, row.id)) > 0) {
    throw new FacetAdminError(
      "CONFLICT",
      "facet is in use by products or variants: remove its values from them first",
    )
  }
  throw new FacetAdminError("CONFLICT", "facet could not be deleted")
}

/**
 * Hard delete of an unused facet: any product or variant link to one of its values refuses the call
 * (`CONFLICT`). Translations, channel links and values are removed explicitly; there is no cascade.
 */
export async function deleteFacet(
  ctx: FacetAdminCtx,
  input: { code: string },
): Promise<{ code: string }> {
  const p = ctx.platform
  const code = normalizeCode(input.code, "facet code")
  const facetId = sql`(SELECT ${facets.id} FROM ${facets} WHERE ${facets.code} = ${code})`
  const used = sql`EXISTS (SELECT 1 FROM ${productFacetValues}
      WHERE ${productFacetValues.facetValueId} IN (
        SELECT ${facetValues.id} FROM ${facetValues} WHERE ${facetValues.facetId} = ${facetId}))
    OR EXISTS (SELECT 1 FROM ${variantFacetValues}
      WHERE ${variantFacetValues.facetValueId} IN (
        SELECT ${facetValues.id} FROM ${facetValues} WHERE ${facetValues.facetId} = ${facetId}))`
  const guard = sql`${facetExistsGuard(code)} AND NOT (${used})`
  const valueIds = sql`(SELECT ${facetValues.id} FROM ${facetValues} WHERE ${facetValues.facetId} = ${facetId})`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "facet",
        entityPublicId: code,
        channelId: ctx.channel.id,
        after: { code, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .delete(facetValueChannels)
      .where(sql`${facetValueChannels.facetValueId} IN ${valueIds} AND ${guard}`)
      .toSQL(),
    p.db
      .delete(facetValueTranslations)
      .where(sql`${facetValueTranslations.facetValueId} IN ${valueIds} AND ${guard}`)
      .toSQL(),
    p.db.delete(facetValues).where(sql`${facetValues.facetId} = ${facetId} AND ${guard}`).toSQL(),
    p.db
      .delete(facetChannels)
      .where(sql`${facetChannels.facetId} = ${facetId} AND ${guard}`)
      .toSQL(),
    p.db
      .delete(facetTranslations)
      .where(sql`${facetTranslations.facetId} = ${facetId} AND ${guard}`)
      .toSQL(),
    p.db.delete(facets).where(sql`${facets.code} = ${code} AND ${guard}`).toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) await classifyDeleteMiss(p.db, code)
  } catch (error) {
    if (error instanceof FacetAdminError) throw error
    mapFacetWriteError(error)
  }
  await purgeCatalogListings(p)
  return { code }
}
