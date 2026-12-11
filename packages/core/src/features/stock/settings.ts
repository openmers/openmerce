import { products } from "@openmers/db"
import { isNull } from "drizzle-orm"
import { z } from "zod"
import type { Db } from "../../platform"
import { reindexJob } from "../catalog/products/statements"
import { auditActorOf } from "../catalog/products/types"
import { enqueueStatement } from "../outbox"
import {
  getSettings,
  registerSetting,
  resolveSetting,
  type ScopeRef,
  type SettingRow,
  setSetting,
} from "../settings"
import { DEFAULT_BUCKET_THRESHOLDS } from "./bucket/stockBucket"
import type { StockCtx } from "./types"

/** Lowest sellable quantity the channel marks `low`; 0 disables the `low` bucket. */
export const DEFAULT_LOW_STOCK_THRESHOLD = DEFAULT_BUCKET_THRESHOLDS.low
export const MAX_LOW_STOCK_THRESHOLD = 10_000
export const STOCK_LOW_STOCK_THRESHOLD_KEY = "stock.lowStockThreshold"

const thresholdSchema = z.number().int().min(0).max(MAX_LOW_STOCK_THRESHOLD)
const scopes = ["global", "channel"] as const

// Per-channel low-stock threshold (04-stok §5); falls back to the code default when unset.
registerSetting(STOCK_LOW_STOCK_THRESHOLD_KEY, {
  schema: thresholdSchema,
  default: DEFAULT_LOW_STOCK_THRESHOLD,
  scopes,
})

export type StockSettings = { lowStockThreshold: number }

export const stockSettingsPatchSchema = z.object({
  lowStockThreshold: thresholdSchema.optional(),
})

export type StockSettingsPatch = z.infer<typeof stockSettingsPatchSchema>

function readThreshold(rows: readonly SettingRow[], channelId: number | null): number {
  const parsed = thresholdSchema.safeParse(
    resolveSetting(STOCK_LOW_STOCK_THRESHOLD_KEY, rows, channelId),
  )
  return parsed.success ? parsed.data : DEFAULT_LOW_STOCK_THRESHOLD
}

function scopeRefs(channelIds: readonly number[]): ScopeRef[] {
  return [
    { scope: "global", scopeId: 0 },
    ...channelIds.map((channelId) => ({ scope: "channel" as const, scopeId: channelId })),
  ]
}

/** Channel → global → code default; a stale row falls back to the code default. */
export async function resolveStockSettings(
  db: Db,
  channelId: number | null,
): Promise<StockSettings> {
  const rows = await getSettings(db, scopeRefs(channelId === null ? [] : [channelId]))
  return { lowStockThreshold: readThreshold(rows, channelId) }
}

export async function loadLowStockThreshold(db: Db, channelId: number | null): Promise<number> {
  return (await resolveStockSettings(db, channelId)).lowStockThreshold
}

/** Threshold per channel in one settings read; used by the read-model rebuild. */
export async function loadLowStockThresholds(
  db: Db,
  channelIds: readonly number[],
): Promise<Map<number, number>> {
  const unique = [...new Set(channelIds)]
  const rows = await getSettings(db, scopeRefs(unique))
  return new Map(unique.map((channelId) => [channelId, readThreshold(rows, channelId)]))
}

// The storefront bucket is precomputed per product, so a new threshold needs every product rebuilt.
// shortcut: one job per product regardless of channel, add a bulk reindex job for very large catalogs.
async function reindexAll(ctx: StockCtx): Promise<void> {
  const { db } = ctx.platform
  const rows = await db
    .select({ publicId: products.publicId })
    .from(products)
    .where(isNull(products.deletedAt))
  for (let i = 0; i < rows.length; i += 50) {
    await ctx.platform.atomic(
      rows
        .slice(i, i + 50)
        .map((row) => enqueueStatement(db, reindexJob(row.publicId, ctx.requestId), ctx.now)),
    )
  }
}

/** Writes only the provided keys to the request channel; each write is audited by `setSetting`. */
export async function updateStockSettings(
  ctx: StockCtx,
  patch: StockSettingsPatch,
): Promise<StockSettings> {
  if (patch.lowStockThreshold !== undefined) {
    await setSetting(
      ctx.platform,
      {
        scope: "channel",
        scopeId: ctx.channel.id,
        key: STOCK_LOW_STOCK_THRESHOLD_KEY,
        value: patch.lowStockThreshold,
      },
      ctx.now,
      auditActorOf(ctx),
    )
    await reindexAll(ctx)
  }
  return resolveStockSettings(ctx.platform.db, ctx.channel.id)
}
