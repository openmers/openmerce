import { fulfillments, orders, returns } from "@openmers/db"
import { and, asc, eq, gt, sql } from "drizzle-orm"
import { ANONYMOUS_ACTOR } from "../../../ctx"
import type { Platform } from "../../../platform"
import { transitionOrder } from "../../orders/transitions/transitionOrder"
import { OrderError } from "../../orders/types"
import { loadReturnSettings } from "../returns/settings"

export type AutoCompleteDeliveredInput = {
  now: number
  /** Orders read per page; the sweep keeps paging until no candidate is left. */
  pageSize?: number
}

const DAY_MS = 86_400_000
const REQUEST_ID = "maintenance.orders.auto_complete_delivered"

/**
 * Moves delivered `placed` orders to `completed` once the channel's return window has closed. A row
 * qualifies only when payment is fully settled, fulfillment is delivered, there is no stock
 * exception and no return is open (`requested`/`approved`). The window starts at the last delivery
 * timestamp of the delivered fulfillments and falls back to their last update when `delivered_at`
 * is missing. Each move goes through `transitionOrder`, so the event row and audit are written.
 * Paged by id and idempotent: a row that no longer matches is left alone on the next tick.
 */
export async function autoCompleteDelivered(
  platform: Platform,
  input: AutoCompleteDeliveredInput,
): Promise<number> {
  const pageSize = input.pageSize ?? 50
  const maxDaysByChannel = new Map<number, number>()
  let cursor = 0
  let completed = 0
  for (;;) {
    const page = await platform.db
      .select({
        id: orders.id,
        publicId: orders.publicId,
        channelId: orders.channelId,
        deliveredAt: sql<number | null>`coalesce(
          (SELECT max(f."delivered_at") FROM ${fulfillments} f
            WHERE f."order_id" = ${orders.id} AND f."state" = 'delivered'),
          (SELECT max(f."updated_at") FROM ${fulfillments} f
            WHERE f."order_id" = ${orders.id} AND f."state" = 'delivered')
        )`,
      })
      .from(orders)
      .where(
        and(
          gt(orders.id, cursor),
          eq(orders.state, "placed"),
          eq(orders.paymentStatus, "paid"),
          eq(orders.fulfillmentStatus, "delivered"),
          eq(orders.stockException, false),
          sql`NOT EXISTS (SELECT 1 FROM ${returns} r WHERE r."order_id" = ${orders.id}
            AND r."state" NOT IN ('received', 'rejected'))`,
        ),
      )
      .orderBy(asc(orders.id))
      .limit(pageSize)
    for (const row of page) {
      const deliveredAt = row.deliveredAt === null ? null : Number(row.deliveredAt)
      if (deliveredAt === null) continue
      let maxDays = maxDaysByChannel.get(row.channelId)
      if (maxDays === undefined) {
        maxDays = (await loadReturnSettings(platform.db, row.channelId)).settings.maxDays
        maxDaysByChannel.set(row.channelId, maxDays)
      }
      if (input.now <= deliveredAt + maxDays * DAY_MS) continue
      try {
        const moved = await transitionOrder(
          {
            platform,
            now: input.now,
            actor: ANONYMOUS_ACTOR,
            requestId: REQUEST_ID,
            channelId: row.channelId,
          },
          { orderPublicId: row.publicId, to: "completed" },
        )
        if (moved) completed += 1
      } catch (error) {
        // A concurrent cancel or completion is expected; only unexpected errors fail the task.
        if (error instanceof OrderError) continue
        throw error
      }
    }
    if (page.length < pageSize) return completed
    cursor = page[page.length - 1]?.id ?? cursor
  }
}
