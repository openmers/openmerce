import { prices, products, productTranslations, productVariants } from "@openmers/db"
import { and, desc, eq, inArray, isNull, lt, notExists, or, type SQL, sql } from "drizzle-orm"
import { type Db, inChunks } from "../../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../../auth"
import type { CatalogCtx, ProductStatus } from "../types"
import { decodeProductCursor, encodeProductCursor } from "./cursor"

export type ListProductsInput = {
  cursor?: string
  limit?: number
  status?: ProductStatus
  /** Case-insensitive substring match on any base translation name or active variant SKU. */
  q?: string
  /** Admin record-level policy; absent means a worker/system query without a policy. */
  scope?: CompiledScope
}

export type ProductListItem = {
  publicId: string
  version: number
  status: ProductStatus
  createdAt: number
  updatedAt: number
  name: string
  slug: string
  /** True when at least one active variant has no price in the channel's default list. */
  hasUnpricedVariant: boolean
}

export const PRODUCT_PAGE_DEFAULT = 50
export const PRODUCT_PAGE_MAX = 100

export function productPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? PRODUCT_PAGE_DEFAULT), PRODUCT_PAGE_MAX)
}

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/**
 * Keyset page: `(updated_at, public_id)` descending; walks the `(deleted_at, updated_at)`
 * index (`assertNoFullScan` test). The cursor is the last row's `updated_at`+`public_id`.
 */
export function listProductsQuery(db: Db, input: ListProductsInput = {}) {
  const filters: SQL[] = [isNull(products.deletedAt)]
  if (input.status) filters.push(eq(products.status, input.status))
  const term = input.q?.trim().slice(0, 100)
  if (term) {
    const pattern = `%${escapeLike(term)}%`
    filters.push(sql`(EXISTS (SELECT 1 FROM ${productTranslations}
        WHERE ${productTranslations.productId} = ${products.id}
          AND ${productTranslations.channelId} IS NULL
          AND ${productTranslations.name} LIKE ${pattern} ESCAPE '\\')
      OR EXISTS (SELECT 1 FROM ${productVariants}
        WHERE ${productVariants.productId} = ${products.id}
          AND ${productVariants.deletedAt} IS NULL
          AND ${productVariants.sku} LIKE ${pattern} ESCAPE '\\'))`)
  }
  if (input.cursor) {
    const cursor = decodeProductCursor(input.cursor)
    const older = lt(products.updatedAt, cursor.updatedAt)
    const tie = and(
      eq(products.updatedAt, cursor.updatedAt),
      lt(products.publicId, cursor.publicId),
    )
    filters.push(or(older, tie) as SQL)
  }
  const scoped = withScope(input.scope ?? allowAllScope(), {
    table: products,
    where: and(...filters),
  })
  return db
    .select({
      id: products.id,
      publicId: products.publicId,
      version: products.version,
      status: products.status,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .where(scoped.where)
    .orderBy(desc(products.updatedAt), desc(products.publicId))
    .limit(productPageSize(input.limit) + 1)
}

/**
 * Product ids among `productIds` that have an active variant with no `prices` row in
 * `defaultPriceListId`; `NOT EXISTS` walks the `prices` PK prefix `(price_list_id, variant_id)`.
 * A channel with no default list returns an empty set (nothing can be checked), so the badge is
 * hidden instead of flagging every product.
 */
export function unpricedVariantProductIdsQuery(
  db: Db,
  defaultPriceListId: number | null,
  productIds: number[],
) {
  if (defaultPriceListId === null || productIds.length === 0) return null
  return db
    .select({ productId: productVariants.productId })
    .from(productVariants)
    .where(
      and(
        inArray(productVariants.productId, productIds),
        isNull(productVariants.deletedAt),
        notExists(
          db
            .select({ one: prices.minQty })
            .from(prices)
            .where(
              and(
                eq(prices.priceListId, defaultPriceListId),
                eq(prices.variantId, productVariants.id),
              ),
            ),
        ),
      ),
    )
    .groupBy(productVariants.productId)
}

/** The page's product ids that have an unpriced active variant; one query per page. */
async function unpricedProductIds(
  db: Db,
  defaultPriceListId: number | null,
  productIds: number[],
): Promise<Set<number>> {
  const query = unpricedVariantProductIdsQuery(db, defaultPriceListId, productIds)
  if (!query) return new Set()
  const rows = await query
  return new Set(rows.map((row) => row.productId))
}

/** Admin list: cursor-paginated `{ items, nextCursor }`; name/slug in the requested language, else the first translation. */
export async function listProducts(
  ctx: Pick<CatalogCtx, "platform" | "channel" | "lang">,
  input: ListProductsInput = {},
): Promise<{ items: ProductListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = productPageSize(input.limit)
  const rows = await listProductsQuery(db, input)
  const page = rows.slice(0, limit)
  const ids = page.map((row) => row.id)
  // The page is capped at PRODUCT_PAGE_MAX, but chunk anyway: the bound-list helper keeps this
  // correct if the page size grows and matches every other id-list read.
  const translations = await inChunks(ids, (chunk) =>
    db
      .select()
      .from(productTranslations)
      .where(
        and(inArray(productTranslations.productId, chunk), isNull(productTranslations.channelId)),
      )
      .orderBy(productTranslations.lang),
  )

  const unpriced = await unpricedProductIds(db, ctx.channel.defaultPriceListId, ids)

  const items = page.map((row) => {
    const forProduct = translations.filter((t) => t.productId === row.id)
    const chosen = forProduct.find((t) => t.lang === ctx.lang) ?? forProduct[0]
    return {
      publicId: row.publicId,
      version: row.version,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      name: chosen?.name ?? "",
      slug: chosen?.slug ?? "",
      hasUnpricedVariant: unpriced.has(row.id),
    }
  })
  const last = page.at(-1)
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeProductCursor(last) : null,
  }
}
