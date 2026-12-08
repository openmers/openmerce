import { channels, statsDailyProducts, statsDailySales } from "@openmers/db"
import { and, asc, eq } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { rebuildDay } from "../rebuild/rebuildDay"
import { channelDay } from "../time/channelDay"
import { dayBounds } from "../time/dayBounds"

/**
 * Nightly verification (05-ticaret/16-raporlama.md sections 3 and 8): for every channel, re-derive
 * the last `days` days from the transaction tables and compare each day's summary with what was
 * stored. A day that differs is rebuilt in place and logged with `console.warn`. Returns the count
 * of `(channel, day)` pairs that were out of date (0 = every summary matched).
 */
export type VerifyRecentDaysInput = {
  now: number
  /** Number of calendar days per channel to check; defaults to 3. */
  days?: number
}

async function readSummary(platform: Platform, channelId: number, day: string): Promise<string> {
  const sales = await platform.db
    .select()
    .from(statsDailySales)
    .where(and(eq(statsDailySales.channelId, channelId), eq(statsDailySales.day, day)))
    .orderBy(asc(statsDailySales.currency))
  const products = await platform.db
    .select()
    .from(statsDailyProducts)
    .where(and(eq(statsDailyProducts.channelId, channelId), eq(statsDailyProducts.day, day)))
    .orderBy(asc(statsDailyProducts.currency), asc(statsDailyProducts.variantId))
  // a cancelled sale leaves an all-zero row behind, which a rebuild drops: not a difference
  return JSON.stringify({
    sales: sales.filter((r) => r.orderCount || r.gross || r.refundedAmount || r.refundCount),
    products: products.filter((r) => r.quantity || r.netAmount || r.refundedQuantity),
  })
}

/** Today, yesterday, … in `timeZone`, walking back across DST-safe day boundaries. */
function recentDays(now: number, timeZone: string, count: number): string[] {
  const days: string[] = []
  let cursor = now
  for (let i = 0; i < count; i++) {
    const day = channelDay(cursor, timeZone)
    days.push(day)
    cursor = dayBounds(day, timeZone)[0] - 1
  }
  return days
}

export async function verifyRecentDays(
  platform: Platform,
  input: VerifyRecentDaysInput,
): Promise<number> {
  const count = Math.max(1, Math.trunc(input.days ?? 3))
  const rows = await platform.db
    .select({ id: channels.id, timezone: channels.timezone })
    .from(channels)

  let mismatches = 0
  for (const channel of rows) {
    for (const day of recentDays(input.now, channel.timezone, count)) {
      const before = await readSummary(platform, channel.id, day)
      await rebuildDay(platform, {
        channelId: channel.id,
        day,
        timezone: channel.timezone,
        now: input.now,
      })
      const after = await readSummary(platform, channel.id, day)
      if (before === after) continue
      mismatches += 1
      console.warn(`[reports.verify] summary mismatch rebuilt: channel ${channel.id} day ${day}`)
    }
  }
  return mismatches
}
