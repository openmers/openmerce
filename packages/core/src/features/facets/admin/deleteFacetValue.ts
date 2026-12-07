import {
  facets,
  facetValueChannels,
  facetValues,
  facetValueTranslations,
  productFacetValues,
  variantFacetValues,
} from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected, type Db } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  facetValueExistsGuard,
  facetValueIdByCode,
  facetValueReferenceCount,
  mapFacetWriteError,
  normalizeCode,
  purgeCatalogListings,
} from "./statements"
import { auditActorOf, type FacetAdminCtx, FacetAdminError } from "./types"

async function classifyDeleteMiss(db: Db, facetCode: string, code: string): Promise<never> {
  const facet = (
    await db.select({ id: facets.id }).from(facets).where(eq(facets.code, facetCode)).limit(1)
  )[0]
  if (!facet) throw new FacetAdminError("NOT_FOUND", "facet not found")
  const row = (
    await db
      .select({ id: facetValues.id })
      .from(facetValues)
      .where(and(eq(facetValues.facetId, facet.id), eq(facetValues.code, code)))
      .limit(1)
  )[0]
  if (!row) throw new FacetAdminError("NOT_FOUND", "facet value not found")
  if ((await facetValueReferenceCount(db, row.id)) > 0) {
    throw new FacetAdminError(
      "CONFLICT",
      "facet value is in use by products or variants: remove it from them first",
    )
  }
  throw new FacetAdminError("CONFLICT", "facet value could not be deleted")
}

/**
 * Hard delete of an unused facet value: any product or variant link refuses the call (`CONFLICT`).
 * Channel links and translations are removed explicitly; there is no cascade.
 */
export async function deleteFacetValue(
  ctx: FacetAdminCtx,
  input: { facetCode: string; code: string },
): Promise<{ facetCode: string; code: string }> {
  const p = ctx.platform
  const facetCode = normalizeCode(input.facetCode, "facet code")
  const code = normalizeCode(input.code, "facet value code")
  const facetValueId = facetValueIdByCode(facetCode, code)
  const unused = sql`NOT EXISTS (SELECT 1 FROM ${productFacetValues}
      WHERE ${productFacetValues.facetValueId} = ${facetValueId})
    AND NOT EXISTS (SELECT 1 FROM ${variantFacetValues}
      WHERE ${variantFacetValues.facetValueId} = ${facetValueId})`
  const guard = sql`${facetValueExistsGuard(facetCode, code)} AND ${unused}`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "facet_value",
        entityPublicId: `${facetCode}:${code}`,
        channelId: ctx.channel.id,
        after: { facetCode, code, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    p.db
      .delete(facetValueChannels)
      .where(sql`${facetValueChannels.facetValueId} = ${facetValueId} AND ${guard}`)
      .toSQL(),
    p.db
      .delete(facetValueTranslations)
      .where(sql`${facetValueTranslations.facetValueId} = ${facetValueId} AND ${guard}`)
      .toSQL(),
    p.db.delete(facetValues).where(sql`${facetValues.id} = ${facetValueId} AND ${guard}`).toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      await classifyDeleteMiss(p.db, facetCode, code)
    }
  } catch (error) {
    if (error instanceof FacetAdminError) throw error
    mapFacetWriteError(error)
  }
  await purgeCatalogListings(p)
  return { facetCode, code }
}
