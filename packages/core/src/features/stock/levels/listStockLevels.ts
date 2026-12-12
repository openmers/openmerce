import {
  channelStockLocations,
  productTranslations,
  productVariants,
  stockLevels,
} from "@openmers/db"
import { and, asc, eq, gt, isNull, type SQL, sql } from "drizzle-orm"
import type { Db } from "../../../platform"
import { loadLowStockThreshold } from "../settings"
import { type StockCtx, StockError } from "../types"

export type ListStockLevelsInput = {
  cursor?: string
  limit?: number
  q?: string
  lowOnly?: boolean
}

export type StockLevelRow = {
  variantId: string
  sku: string
  productName: string
  onHand: number
  reserved: number
  /** `on_hand − reserved − safety` summed over the channel's warehouses. */
  available: number
}

export const STOCK_LEVELS_PAGE_DEFAULT = 50
export const STOCK_LEVELS_PAGE_MAX = 100

const CURSOR_SHAPE = /^\d{1,16}$/

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

function pageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? STOCK_LEVELS_PAGE_DEFAULT), STOCK_LEVELS_PAGE_MAX)
}

/**
 * One row per tracked variant (a level row in one of the channel's linked warehouses), summed over
 * those warehouses — the same rule as the low-stock report. `threshold` keeps variants whose
 * available stock is at or below it. Walks the `stock_levels` PK `(variant_id, …)` in order with a
 * keyset on the variant id (`assertNoFullScan` test).
 */
export function listStockLevelsQuery(
  db: Db,
  channelId: number,
  input: { cursor?: string; limit?: number; q?: string; lang: string; threshold?: number },
) {
  const filters: SQL[] = []
  if (input.cursor) {
    if (!CURSOR_SHAPE.test(input.cursor)) throw new StockError("INVALID_INPUT", "invalid cursor")
    filters.push(gt(stockLevels.variantId, Number(input.cursor)))
  }
  const term = input.q?.trim().slice(0, 100)
  if (term) {
    const pattern = `%${escapeLike(term)}%`
    filters.push(sql`(${productVariants.sku} LIKE ${pattern} ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM ${productTranslations}
        WHERE ${productTranslations.productId} = ${productVariants.productId}
          AND ${productTranslations.name} LIKE ${pattern} ESCAPE '\\'))`)
  }
  const available = sql<number>`sum(${stockLevels.onHand} - ${stockLevels.reserved} - ${stockLevels.safety})`
  const productName = sql<
    string | null
  >`(SELECT ${productTranslations.name} FROM ${productTranslations}
    WHERE ${productTranslations.productId} = ${productVariants.productId}
      AND ${productTranslations.channelId} IS NULL
    ORDER BY ${productTranslations.lang} = ${input.lang} DESC, ${productTranslations.id} LIMIT 1)`
  const query = db
    .select({
      id: stockLevels.variantId,
      variantId: productVariants.publicId,
      sku: productVariants.sku,
      productName,
      onHand: sql<number>`sum(${stockLevels.onHand})`,
      reserved: sql<number>`sum(${stockLevels.reserved})`,
      available,
    })
    .from(stockLevels)
    .innerJoin(
      channelStockLocations,
      and(
        eq(channelStockLocations.locationId, stockLevels.locationId),
        eq(channelStockLocations.channelId, channelId),
      ),
    )
    .innerJoin(
      productVariants,
      and(eq(productVariants.id, stockLevels.variantId), isNull(productVariants.deletedAt)),
    )
    .where(filters.length > 0 ? and(...filters) : undefined)
    .groupBy(stockLevels.variantId)
  const filtered =
    input.threshold === undefined ? query : query.having(sql`${available} <= ${input.threshold}`)
  return filtered.orderBy(asc(stockLevels.variantId)).limit(pageSize(input.limit) + 1)
}

/** Admin read: channel stock per variant; `lowOnly` applies the channel's low-stock threshold. */
export async function listStockLevels(
  ctx: Pick<StockCtx, "platform" | "channel" | "lang">,
  input: ListStockLevelsInput = {},
): Promise<{ items: StockLevelRow[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const threshold = input.lowOnly ? await loadLowStockThreshold(db, ctx.channel.id) : undefined
  const limit = pageSize(input.limit)
  const rows = await listStockLevelsQuery(db, ctx.channel.id, {
    ...input,
    lang: ctx.lang,
    threshold,
  })
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map((row) => ({
      variantId: row.variantId,
      sku: row.sku,
      productName: row.productName ?? "",
      onHand: Number(row.onHand),
      reserved: Number(row.reserved),
      available: Number(row.available),
    })),
    nextCursor: rows.length > limit && last ? String(last.id) : null,
  }
}
