import { collections } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, affected, type Db } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  collectionVersionGuard,
  mapCollectionWriteError,
  memberProductPublicIds,
  purgeCatalogListings,
  reindexStatements,
} from "./statements"
import { auditActorOf, type CollectionAdminCtx, CollectionError } from "./types"

async function classifyDeleteMiss(db: Db, publicId: string): Promise<never> {
  const row = (
    await db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.publicId, publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new CollectionError("NOT_FOUND", "collection not found")
  const children = await db
    .select({ id: collections.id })
    .from(collections)
    .where(and(eq(collections.parentId, row.id), isNull(collections.deletedAt)))
    .limit(1)
  if (children.length > 0) {
    throw new CollectionError(
      "CONFLICT",
      "collection has child collections: move or delete them first",
    )
  }
  throw new CollectionError("CONFLICT", "collection was changed by another request")
}

/**
 * Soft delete (sets `deleted_at`), versioned like a product. A collection with live children is refused
 * (`CONFLICT`); every member product is reindexed so its read model drops this collection.
 */
export async function deleteCollection(
  ctx: CollectionAdminCtx,
  input: { publicId: string; version: number },
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const next = input.version + 1
  const hasChildren = sql`NOT EXISTS (SELECT 1 FROM ${collections} AS child
    JOIN ${collections} AS parent ON parent."id" = child."parent_id"
    WHERE parent."public_id" = ${input.publicId} AND child."deleted_at" IS NULL)`
  const guard = sql`${collectionVersionGuard(input.publicId, input.version)} AND ${hasChildren}`
  const row = (
    await p.db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.publicId, input.publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  const affectedProducts = row ? await memberProductPublicIds(p.db, row.id) : []
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "products:delete",
        entityType: "collection",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, deleted: true, version: next },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    ...reindexStatements(p.db, affectedProducts, ctx.now, ctx.requestId, guard),
    p.db
      .update(collections)
      .set({ deletedAt: ctx.now, version: next, updatedAt: ctx.now })
      .where(
        and(
          eq(collections.publicId, input.publicId),
          eq(collections.version, input.version),
          isNull(collections.deletedAt),
          hasChildren,
        ),
      )
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) await classifyDeleteMiss(p.db, input.publicId)
  } catch (error) {
    if (error instanceof CollectionError) throw error
    mapCollectionWriteError(error)
  }
  await purgeCatalogListings(p)
  return { publicId: input.publicId, version: next }
}
