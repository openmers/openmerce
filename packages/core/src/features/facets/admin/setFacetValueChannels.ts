import { facets, facetValueChannels, facetValues } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import { auditStatement } from "../../audit"
import {
  facetValueChannelStatements,
  facetValueProductPublicIds,
  mapFacetWriteError,
  normalizeCode,
  purgeCatalogListings,
  reindexStatements,
  resolveChannelIds,
} from "./statements"
import {
  auditActorOf,
  type FacetAdminCtx,
  FacetAdminError,
  type SetFacetValueChannelsInput,
} from "./types"

/**
 * Replaces the value's channel set in one `atomic()`. An empty list is allowed and means the value is
 * visible on no channel. Every product linked to the value is reindexed.
 */
export async function setFacetValueChannels(
  ctx: FacetAdminCtx,
  input: SetFacetValueChannelsInput,
): Promise<{ facetCode: string; code: string; channelIds: string[] }> {
  const p = ctx.platform
  const facetCode = normalizeCode(input.facetCode, "facet code")
  const code = normalizeCode(input.code, "facet value code")
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const facet = (
    await p.db.select({ id: facets.id }).from(facets).where(eq(facets.code, facetCode)).limit(1)
  )[0]
  if (!facet) throw new FacetAdminError("NOT_FOUND", "facet not found")
  const row = (
    await p.db
      .select({ id: facetValues.id })
      .from(facetValues)
      .where(and(eq(facetValues.facetId, facet.id), eq(facetValues.code, code)))
      .limit(1)
  )[0]
  if (!row) throw new FacetAdminError("NOT_FOUND", "facet value not found")

  const affectedProducts = await facetValueProductPublicIds(p.db, facetCode, code)
  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db.delete(facetValueChannels).where(eq(facetValueChannels.facetValueId, row.id)).toSQL(),
      ...facetValueChannelStatements(facetCode, code, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "products:write",
          entityType: "facet_value",
          entityPublicId: `${facetCode}:${code}`,
          channelId: ctx.channel.id,
          after: { facetCode, code, channelIds: channelPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
      ...reindexStatements(p.db, affectedProducts, ctx.now, ctx.requestId),
    ])
  } catch (error) {
    mapFacetWriteError(error)
  }
  await purgeCatalogListings(p)
  return { facetCode, code, channelIds: channelPublicIds }
}
