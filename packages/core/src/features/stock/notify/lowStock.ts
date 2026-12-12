// Low-stock crossing producer (SIRA 238): a variant is low when its sellable quantity
// (`on_hand − reserved − safety` across warehouses) is at or below the channel threshold. A write
// that moves it from above to at-or-below enqueues one `stock.low` event in the same `atomic()`;
// later writes below the threshold do not enqueue anything.

import { settings } from "@openmers/db"
import type { SQL } from "drizzle-orm"
import { sql } from "drizzle-orm"
import type { AtomicStatement, Db, Platform } from "../../../platform"
import { enqueueStatement } from "../../outbox"
import { DEFAULT_LOW_STOCK_THRESHOLD, STOCK_LOW_STOCK_THRESHOLD_KEY } from "../settings"

/** Outbox event the notify handler consumes; see `handlers/lowStockAdmin.ts`. */
export const STOCK_LOW_EVENT = "stock.low"

export type LowStockConfig = {
  channelId: number
  /** 0 disables the low bucket (04-stok §5), so no crossing is reported. */
  threshold: number | SQL
  now: number
}

/** One variant and how this write changes its sellable quantity (negative reduces it). */
export type LowStockTarget = { variantId: number; delta: number | SQL }

function availableSql(variantId: number | SQL): SQL {
  return sql`(SELECT coalesce(sum("on_hand" - "reserved" - "safety"), 0)
    FROM "stock_levels" WHERE "variant_id" = ${variantId})`
}

/** True only when the write crosses from above the threshold to at-or-below it. */
export function lowStockCrossingGuard(
  variantId: number | SQL,
  delta: number | SQL,
  threshold: number | SQL,
): SQL {
  const before = availableSql(variantId)
  return sql`${threshold} > 0 AND ${before} > ${threshold}
    AND (${before} + (${delta})) <= ${threshold}`
}

/**
 * Conditional `INSERT outbox` rows, one `stock.low` event per crossing variant. `when` is the
 * caller's write guard, so nothing is queued when the stock write itself does not happen.
 */
export function lowStockStatements(
  p: Pick<Platform, "db">,
  config: LowStockConfig,
  targets: readonly LowStockTarget[],
  when?: SQL,
): AtomicStatement[] {
  if (typeof config.threshold === "number" && config.threshold <= 0) return []
  const statements: AtomicStatement[] = []
  for (const target of targets) {
    // A no-op delta (a shipment lowers on_hand and reserved together) cannot cross.
    if (typeof target.delta === "number" && target.delta === 0) continue
    const crossing = lowStockCrossingGuard(target.variantId, target.delta, config.threshold)
    statements.push(
      enqueueStatement(
        p.db,
        {
          kind: "event",
          event: STOCK_LOW_EVENT,
          payload: { variant: target.variantId, channel: config.channelId },
        },
        config.now,
        when ? sql`(${when}) AND ${crossing}` : crossing,
      ),
    )
  }
  return statements
}

/** Sum the write quantities per variant so a multi-warehouse line can cross its variant threshold. */
export function variantDeltas(
  lines: readonly { variantId: number; quantity: number }[],
  sign: 1 | -1,
): LowStockTarget[] {
  const totals = new Map<number, number>()
  for (const line of lines) {
    totals.set(line.variantId, (totals.get(line.variantId) ?? 0) + line.quantity)
  }
  return [...totals].map(([variantId, quantity]) => ({ variantId, delta: sign * quantity }))
}

/** Caller helper: the event config with the platform database attached. */
export type StockLowStock = LowStockConfig & { db: Db }

/** Channel → global → code default, resolved inside the write's own SQL (no extra round trip). */
export function lowStockThresholdSql(channelId: number): SQL {
  const key = STOCK_LOW_STOCK_THRESHOLD_KEY
  return sql`coalesce(
    (SELECT json_extract("value", '$') FROM ${settings}
      WHERE "scope" = 'channel' AND "scope_id" = ${channelId} AND "key" = ${key}),
    (SELECT json_extract("value", '$') FROM ${settings}
      WHERE "scope" = 'global' AND "scope_id" = 0 AND "key" = ${key}),
    ${DEFAULT_LOW_STOCK_THRESHOLD}
  )`
}

/** Producer config for one write; the threshold is resolved in SQL with the write. */
export function lowStockConfig(db: Db, channelId: number, now: number): StockLowStock {
  return { db, channelId, now, threshold: lowStockThresholdSql(channelId) }
}
