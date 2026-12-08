import { collectionChannels, collections } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import { auditStatement } from "../../audit"
import {
  collectionChannelStatements,
  mapCollectionWriteError,
  memberProductPublicIds,
  purgeCatalogListings,
  reindexStatements,
  resolveChannelIds,
} from "./statements"
import {
  auditActorOf,
  type CollectionAdminCtx,
  CollectionError,
  type SetCollectionChannelsInput,
} from "./types"

/**
 * Replaces the collection's channel set in one `atomic()`. An empty list is allowed and means the
 * collection is visible on no channel. Every member product is reindexed.
 */
export async function setCollectionChannels(
  ctx: CollectionAdminCtx,
  input: SetCollectionChannelsInput,
): Promise<{ publicId: string; channelIds: string[] }> {
  const p = ctx.platform
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const row = (
    await p.db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.publicId, input.publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new CollectionError("NOT_FOUND", "collection not found")

  const affectedProducts = await memberProductPublicIds(p.db, row.id)
  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db.delete(collectionChannels).where(eq(collectionChannels.collectionId, row.id)).toSQL(),
      ...collectionChannelStatements(input.publicId, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "products:write",
          entityType: "collection",
          entityPublicId: input.publicId,
          channelId: ctx.channel.id,
          after: { publicId: input.publicId, channelIds: channelPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
      ...reindexStatements(p.db, affectedProducts, ctx.now, ctx.requestId),
    ])
  } catch (error) {
    mapCollectionWriteError(error)
  }
  await purgeCatalogListings(p)
  return { publicId: input.publicId, channelIds: channelPublicIds }
}
