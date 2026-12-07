import { facets, facetValues, facetValueTranslations } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import { type AtomicStatement, affected, guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  facetValueExistsGuard,
  facetValueIdByCode,
  facetValueProductPublicIds,
  mapFacetWriteError,
  normalizeCode,
  normalizeTranslations,
  purgeCatalogListings,
  reindexStatements,
} from "./statements"
import {
  auditActorOf,
  type FacetAdminCtx,
  FacetAdminError,
  type UpdateFacetValueInput,
} from "./types"

/**
 * Update: the value row plus a full translation replacement when given. There is no version column on
 * `facet_values`, so this is last-write-wins. Every product linked to the value is reindexed because the
 * value code/name reaches its read model.
 */
export async function updateFacetValue(
  ctx: FacetAdminCtx,
  input: UpdateFacetValueInput,
): Promise<{ facetCode: string; code: string }> {
  const p = ctx.platform
  const facetCode = normalizeCode(input.facetCode, "facet code")
  const oldCode = normalizeCode(input.code, "facet value code")
  const facet = (
    await p.db.select({ id: facets.id }).from(facets).where(eq(facets.code, facetCode)).limit(1)
  )[0]
  if (!facet) throw new FacetAdminError("NOT_FOUND", "facet not found")
  const row = (
    await p.db
      .select()
      .from(facetValues)
      .where(and(eq(facetValues.facetId, facet.id), eq(facetValues.code, oldCode)))
      .limit(1)
  )[0]
  if (!row) throw new FacetAdminError("NOT_FOUND", "facet value not found")

  const update: Partial<typeof facetValues.$inferInsert> = {}
  if (input.patch.code !== undefined) {
    update.code = normalizeCode(input.patch.code, "facet value code")
  }
  const translations =
    input.patch.translations !== undefined
      ? normalizeTranslations(input.patch.translations, "facet value translations")
      : null
  const nextCode = update.code ?? oldCode
  const affectedProducts =
    update.code !== undefined || translations !== null
      ? await facetValueProductPublicIds(p.db, facetCode, oldCode)
      : []
  const guard = facetValueExistsGuard(facetCode, oldCode)
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "facet_value",
        entityPublicId: `${facetCode}:${oldCode}`,
        channelId: ctx.channel.id,
        after: {
          facetCode,
          code: nextCode,
          fields: Object.keys(update),
          translations: translations !== null,
        },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    ...reindexStatements(p.db, affectedProducts, ctx.now, ctx.requestId, guard),
  ]
  if (translations !== null) {
    const facetValueId = facetValueIdByCode(facetCode, oldCode)
    stmts.push(
      p.db
        .delete(facetValueTranslations)
        .where(eq(facetValueTranslations.facetValueId, row.id))
        .toSQL(),
      ...translations.map((t) =>
        guardedInsertStatement(
          facetValueTranslations,
          {
            facetValueId,
            lang: t.lang,
            name: t.name,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          },
          guard,
        ),
      ),
    )
  }
  stmts.push(
    p.db
      .update(facetValues)
      .set({ ...update, updatedAt: ctx.now })
      .where(eq(facetValues.id, row.id))
      .toSQL(),
  )

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new FacetAdminError("NOT_FOUND", "facet value not found")
    }
  } catch (error) {
    if (error instanceof FacetAdminError) throw error
    mapFacetWriteError(error)
  }
  await purgeCatalogListings(p)
  return { facetCode, code: nextCode }
}
