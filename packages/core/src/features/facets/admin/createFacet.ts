import { facets, facetTranslations } from "@openmers/db"
import { sql } from "drizzle-orm"
import { guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  facetIdByCode,
  mapFacetWriteError,
  newFacetChannelStatement,
  normalizeCode,
  normalizeTranslations,
  purgeCatalogListings,
} from "./statements"
import { auditActorOf, type CreateFacetInput, type FacetAdminCtx } from "./types"

/**
 * Facet + translations + a link to the caller's channel + audit in one `atomic()`. The catalog listing
 * tag is purged afterwards; no product read model depends on a brand-new facet yet.
 */
export async function createFacet(
  ctx: FacetAdminCtx,
  input: CreateFacetInput,
): Promise<{ code: string }> {
  const p = ctx.platform
  const code = normalizeCode(input.code, "facet code")
  const translations = normalizeTranslations(input.translations, "facet translations")
  const facetId = facetIdByCode(code)

  const stmts = [
    p.db
      .insert(facets)
      .values({
        code,
        private: input.private ?? false,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    ...translations.map((row) =>
      guardedInsertStatement(
        facetTranslations,
        {
          facetId,
          lang: row.lang,
          name: row.name,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        },
        sql`1 = 1`,
      ),
    ),
    newFacetChannelStatement(code, ctx.channel.id, ctx.now),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:write",
        entityType: "facet",
        entityPublicId: code,
        channelId: ctx.channel.id,
        after: { code, private: input.private ?? false, channels: [ctx.channel.id] },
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
  return { code }
}
