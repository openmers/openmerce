import { collections, collectionVariants, products } from "@openmers/db"
import { and, eq, inArray, isNull } from "drizzle-orm"
import type { AtomicStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { inheritedBranchReindexStatements } from "./recomputeBranch"
import {
  collectionExistsGuard,
  MAX_PRODUCTS,
  mapCollectionWriteError,
  purgeCatalogListings,
  reindexStatements,
  replaceAffectedProducts,
  resolveAssignableProductIds,
  variantIdsOfProducts,
} from "./statements"
import {
  auditActorOf,
  type CollectionAdminCtx,
  CollectionError,
  type SetCollectionProductsInput,
} from "./types"

async function collectionRow(ctx: CollectionAdminCtx, publicId: string) {
  const row = (
    await ctx.platform.db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.publicId, publicId), isNull(collections.deletedAt)))
      .limit(1)
  )[0]
  if (!row) throw new CollectionError("NOT_FOUND", "collection not found")
  return row
}

/** Removal only needs the product to exist; assignment restricts to the caller's channel. */
async function resolveRemovableProductIds(
  ctx: CollectionAdminCtx,
  publicIds: readonly string[],
): Promise<number[]> {
  const unique = [...new Set(publicIds.map((id) => id.trim()))]
  if (unique.length !== publicIds.length) {
    throw new CollectionError("INVALID_INPUT", "duplicate product id")
  }
  if (unique.length > MAX_PRODUCTS) {
    throw new CollectionError("INVALID_INPUT", `at most ${MAX_PRODUCTS} products per call`)
  }
  if (unique.length === 0) return []
  const rows = await ctx.platform.db
    .select({ id: products.id, publicId: products.publicId })
    .from(products)
    .where(and(inArray(products.publicId, unique), isNull(products.deletedAt)))
  const found = new Set(rows.map((row) => row.publicId))
  const missing = unique.filter((publicId) => !found.has(publicId))
  if (missing.length > 0) {
    throw new CollectionError("INVALID_INPUT", `unknown product: ${missing.join(", ")}`)
  }
  return rows.map((row) => row.id)
}

function audit(
  ctx: CollectionAdminCtx,
  publicId: string,
  productPublicIds: readonly string[],
  mode: "set" | "add" | "remove",
) {
  return auditStatement(
    ctx.platform.db,
    {
      actor: auditActorOf(ctx),
      action: "products:write",
      entityType: "collection",
      entityPublicId: publicId,
      channelId: ctx.channel.id,
      after: { publicId, membership: mode, products: productPublicIds },
      requestId: ctx.requestId,
    },
    ctx.now,
  )
}

/** Replaces the whole membership: the underlying `collection_variants` rows of every variant. */
export async function setCollectionProducts(
  ctx: CollectionAdminCtx,
  input: SetCollectionProductsInput,
): Promise<{ publicId: string; productPublicIds: string[] }> {
  const p = ctx.platform
  const row = await collectionRow(ctx, input.publicId)
  const productIds = await resolveAssignableProductIds(p.db, input.productPublicIds, ctx.channel.id)
  const variantIds = await variantIdsOfProducts(p.db, productIds)
  const affected = await replaceAffectedProducts(p.db, row.id, input.productPublicIds)
  const guard = collectionExistsGuard(input.publicId)
  const branch = await inheritedBranchReindexStatements(p.db, row.id, ctx.now, ctx.requestId, guard)
  const stmts: AtomicStatement[] = [
    audit(ctx, input.publicId, [...input.productPublicIds], "set"),
    ...reindexStatements(p.db, affected, ctx.now, ctx.requestId, guard),
    ...branch,
    p.db.delete(collectionVariants).where(eq(collectionVariants.collectionId, row.id)).toSQL(),
    ...variantIds.map((variantId) =>
      p.db
        .insert(collectionVariants)
        .values({ collectionId: row.id, variantId })
        .onConflictDoNothing()
        .toSQL(),
    ),
  ]
  try {
    await p.atomic(stmts)
  } catch (error) {
    if (error instanceof CollectionError) throw error
    mapCollectionWriteError(error)
  }
  await purgeCatalogListings(p)
  return { publicId: input.publicId, productPublicIds: [...input.productPublicIds] }
}

/** Adds products without touching existing members; each product's variants are linked. */
export async function addCollectionProducts(
  ctx: CollectionAdminCtx,
  input: SetCollectionProductsInput,
): Promise<{ publicId: string; productPublicIds: string[] }> {
  const p = ctx.platform
  const row = await collectionRow(ctx, input.publicId)
  const productIds = await resolveAssignableProductIds(p.db, input.productPublicIds, ctx.channel.id)
  const variantIds = await variantIdsOfProducts(p.db, productIds)
  const guard = collectionExistsGuard(input.publicId)
  const branch = await inheritedBranchReindexStatements(p.db, row.id, ctx.now, ctx.requestId, guard)
  const stmts: AtomicStatement[] = [
    audit(ctx, input.publicId, [...input.productPublicIds], "add"),
    ...reindexStatements(p.db, input.productPublicIds, ctx.now, ctx.requestId, guard),
    ...branch,
    ...variantIds.map((variantId) =>
      p.db
        .insert(collectionVariants)
        .values({ collectionId: row.id, variantId })
        .onConflictDoNothing()
        .toSQL(),
    ),
  ]
  try {
    await p.atomic(stmts)
  } catch (error) {
    if (error instanceof CollectionError) throw error
    mapCollectionWriteError(error)
  }
  await purgeCatalogListings(p)
  return { publicId: input.publicId, productPublicIds: [...input.productPublicIds] }
}

/** Removes the products' variants; a product that is not a member simply has nothing to delete. */
export async function removeCollectionProducts(
  ctx: CollectionAdminCtx,
  input: SetCollectionProductsInput,
): Promise<{ publicId: string; productPublicIds: string[] }> {
  const p = ctx.platform
  const row = await collectionRow(ctx, input.publicId)
  const productIds = await resolveRemovableProductIds(ctx, input.productPublicIds)
  const variantIds = await variantIdsOfProducts(p.db, productIds)
  const guard = collectionExistsGuard(input.publicId)
  const branch = await inheritedBranchReindexStatements(p.db, row.id, ctx.now, ctx.requestId, guard)
  const stmts: AtomicStatement[] = [
    audit(ctx, input.publicId, [...input.productPublicIds], "remove"),
    ...reindexStatements(p.db, input.productPublicIds, ctx.now, ctx.requestId, guard),
    ...branch,
  ]
  if (variantIds.length > 0) {
    stmts.push(
      p.db
        .delete(collectionVariants)
        .where(
          and(
            eq(collectionVariants.collectionId, row.id),
            inArray(collectionVariants.variantId, variantIds),
          ),
        )
        .toSQL(),
    )
  }
  try {
    await p.atomic(stmts)
  } catch (error) {
    if (error instanceof CollectionError) throw error
    mapCollectionWriteError(error)
  }
  await purgeCatalogListings(p)
  return { publicId: input.publicId, productPublicIds: [...input.productPublicIds] }
}
