import { facets, facetTranslations } from "@openmers/db"
import { eq } from "drizzle-orm"
import { type AtomicStatement, affected, guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  facetExistsGuard,
  facetIdByCode,
  facetProductPublicIds,
  mapFacetWriteError,
  normalizeCode,
  normalizeTranslations,
  purgeCatalogListings,
  reindexStatements,
} from "./statements"
import { auditActorOf, type FacetAdminCtx, FacetAdminError, type UpdateFacetInput } from "./types"

/**
 * Update: the row plus a full translation replacement when given. There is no version column on `facets`,
 * so this is last-write-wins; a concurrently deleted row writes nothing and returns `NOT_FOUND`.
 * Every affected product is reindexed because the facet code/name/visibility reaches its read model.
 */
export async function updateFacet(
  ctx: FacetAdminCtx,
  input: UpdateFacetInput,
): Promise<{ code: string }> {
  const p = ctx.platform
  const oldCode = normalizeCode(input.code, "facet code")
  const row = (await p.db.select().from(facets).where(eq(facets.code, oldCode)).limit(1))[0]
  if (!row) throw new FacetAdminError("NOT_FOUND", "facet not found")

  const update: Partial<typeof facets.$inferInsert> = {}
  if (input.patch.code !== undefined) update.code = normalizeCode(input.patch.code, "facet code")
  if (input.patch.private !== undefined) update.private = input.patch.private
  const translations =
    input.patch.translations !== undefined
      ? normalizeTranslations(input.patch.translations, "facet translations")
      : null

  const affectsProducts =
    update.code !== undefined || update.private !== undefined || translations !== null
  const affectedProducts = affectsProducts ? await facetProductPublicIds(p.db, oldCode) : []
  const nextCode = update.code ?? oldCode
  const guard = facetExistsGuard(oldCode)
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "facet",
        entityPublicId: oldCode,
        channelId: ctx.channel.id,
        after: { code: nextCode, fields: Object.keys(update), translations: translations !== null },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    ...reindexStatements(p.db, affectedProducts, ctx.now, ctx.requestId, guard),
  ]
  if (translations !== null) {
    const facetId = facetIdByCode(oldCode)
    stmts.push(
      p.db.delete(facetTranslations).where(eq(facetTranslations.facetId, row.id)).toSQL(),
      ...translations.map((t) =>
        guardedInsertStatement(
          facetTranslations,
          {
            facetId,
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
      .update(facets)
      .set({ ...update, updatedAt: ctx.now })
      .where(eq(facets.code, oldCode))
      .toSQL(),
  )

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new FacetAdminError("NOT_FOUND", "facet not found")
    }
  } catch (error) {
    if (error instanceof FacetAdminError) throw error
    mapFacetWriteError(error)
  }
  await purgeCatalogListings(p)
  return { code: nextCode }
}
