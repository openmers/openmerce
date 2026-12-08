import { collections } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import {
  collectionExistsGuard,
  depthOf,
  isAncestor,
  MAX_DEPTH,
  mapCollectionWriteError,
  memberProductPublicIds,
  purgeCatalogListings,
  reindexStatements,
  subtreeHeight,
} from "./statements"
import {
  auditActorOf,
  type CollectionAdminCtx,
  CollectionError,
  type MoveCollectionInput,
} from "./types"

/** Validates cycle and depth before changing the parent. */
async function resolveTarget(
  ctx: CollectionAdminCtx,
  publicId: string,
  parentPublicId: string | null,
) {
  const p = ctx.platform
  const row = (
    await p.db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.publicId, publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new CollectionError("NOT_FOUND", "collection not found")
  if (parentPublicId === null) {
    if ((await subtreeHeight(p.db, row.id)) > MAX_DEPTH) {
      throw new CollectionError("INVALID_INPUT", `collections nest at most ${MAX_DEPTH} levels`)
    }
    return { id: row.id, parentId: null }
  }
  const parent = (
    await p.db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.publicId, parentPublicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!parent) throw new CollectionError("INVALID_INPUT", "parent collection not found")
  if (parent.id === row.id || (await isAncestor(p.db, row.id, parent.id))) {
    throw new CollectionError("INVALID_INPUT", "a collection cannot move under its own subtree")
  }
  const newDepth = (await depthOf(p.db, parent.id)) + 1
  const height = await subtreeHeight(p.db, row.id)
  if (newDepth + height - 1 > MAX_DEPTH) {
    throw new CollectionError("INVALID_INPUT", `collections nest at most ${MAX_DEPTH} levels`)
  }
  return { id: row.id, parentId: parent.id }
}

/** Re-parents and positions one collection; cycles and the depth cap are refused. */
export async function moveCollection(
  ctx: CollectionAdminCtx,
  input: MoveCollectionInput,
): Promise<{ publicId: string }> {
  const p = ctx.platform
  if (input.position < 0) throw new CollectionError("INVALID_INPUT", "position cannot be negative")
  const target = await resolveTarget(ctx, input.publicId, input.parentId)
  const guard = collectionExistsGuard(input.publicId)
  const affectedProducts = await memberProductPublicIds(p.db, target.id)

  try {
    const stmts: AtomicStatement[] = [
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "products:write",
          entityType: "collection",
          entityPublicId: input.publicId,
          channelId: ctx.channel.id,
          after: { publicId: input.publicId, parentId: input.parentId, position: input.position },
          requestId: ctx.requestId,
        },
        ctx.now,
        guard,
      ),
      ...reindexStatements(p.db, affectedProducts, ctx.now, ctx.requestId, guard),
      p.db
        .update(collections)
        .set({ parentId: target.parentId, position: input.position, updatedAt: ctx.now })
        .where(and(eq(collections.id, target.id), sql`${guard}`))
        .toSQL(),
    ]
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new CollectionError("NOT_FOUND", "collection not found")
    }
  } catch (error) {
    if (error instanceof CollectionError) throw error
    mapCollectionWriteError(error)
  }
  await purgeCatalogListings(p)
  return { publicId: input.publicId }
}
