import { facetChannels, facets } from "@openmers/db"
import { eq } from "drizzle-orm"
import { auditStatement } from "../../audit"
import {
  facetChannelStatements,
  facetProductPublicIds,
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
  type SetFacetChannelsInput,
} from "./types"

/**
 * Replaces the facet's channel set in one `atomic()`. An empty list is allowed and means the facet is
 * visible on no channel. Every product using one of its values is reindexed.
 */
export async function setFacetChannels(
  ctx: FacetAdminCtx,
  input: SetFacetChannelsInput,
): Promise<{ code: string; channelIds: string[] }> {
  const p = ctx.platform
  const code = normalizeCode(input.code, "facet code")
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const row = (
    await p.db.select({ id: facets.id }).from(facets).where(eq(facets.code, code)).limit(1)
  )[0]
  if (!row) throw new FacetAdminError("NOT_FOUND", "facet not found")

  const affectedProducts = await facetProductPublicIds(p.db, code)
  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db.delete(facetChannels).where(eq(facetChannels.facetId, row.id)).toSQL(),
      ...facetChannelStatements(code, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "products:write",
          entityType: "facet",
          entityPublicId: code,
          channelId: ctx.channel.id,
          after: { code, channelIds: channelPublicIds },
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
  return { code, channelIds: channelPublicIds }
}
