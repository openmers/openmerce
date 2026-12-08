import { sql } from "drizzle-orm"
import { type AtomicStatement, type Platform, sqlStatement } from "../../../platform"
import { dayBounds } from "../time/dayBounds"

/**
 * Rebuilds one `(day, channel)` summary from the transaction tables (05-ticaret/16-raporlama.md
 * section 3). Everything happens in one `atomic()`, so a reader never sees a half-rebuilt day, and
 * the same rules as the incremental consumers are expressed in SQL:
 * - sales: non-cancelled orders booked on their `placed_at` day (order.placed + order.cancelled
 *   net to zero, so only the surviving orders are aggregated);
 * - refunds: settled, positive, non-reversal refunds booked on `refunds.created_at`, by currency;
 * - returned units: from `returns.lines`, only for the smallest-id settled refund of a return.
 *
 * Pending outbox events whose data this rebuild already reflects are marked applied in the same
 * `atomic()`. Otherwise a later delivery of a not-yet-consumed `order.placed` / `order.cancelled`
 * / `refund.settled` would add the same numbers a second time.
 */
export type RebuildDayInput = {
  channelId: number
  day: string
  timezone: string
  /** Accepted for call-site symmetry; the rebuild is clock-independent. */
  now: number
}

const deleteSales = (day: string, channelId: number): AtomicStatement =>
  sqlStatement(
    sql`delete from "stats_daily_sales" where "day" = ${day} and "channel_id" = ${channelId}`,
  )

const deleteProducts = (day: string, channelId: number): AtomicStatement =>
  sqlStatement(
    sql`delete from "stats_daily_products" where "day" = ${day} and "channel_id" = ${channelId}`,
  )

const insertSales = (day: string, channelId: number, start: number, end: number): AtomicStatement =>
  sqlStatement(sql`
    insert into "stats_daily_sales"
      ("day", "channel_id", "currency", "order_count", "gross", "discount", "net", "tax",
       "shipping", "refunded_amount", "refund_count")
    select ${day}, o."channel_id", o."currency", count(*),
      coalesce(sum(o."total_gross"), 0), coalesce(sum(o."discount_total"), 0),
      coalesce(sum(o."subtotal_net"), 0), coalesce(sum(o."tax_total"), 0),
      coalesce(sum(o."shipping_total"), 0), 0, 0
    from "orders" o
    where o."channel_id" = ${channelId} and o."state" <> 'cancelled'
      and o."placed_at" >= ${start} and o."placed_at" < ${end}
    group by o."currency"
  `)

const upsertRefundSales = (
  day: string,
  channelId: number,
  start: number,
  end: number,
): AtomicStatement =>
  sqlStatement(sql`
    insert into "stats_daily_sales"
      ("day", "channel_id", "currency", "order_count", "gross", "discount", "net", "tax",
       "shipping", "refunded_amount", "refund_count")
    select ${day}, o."channel_id", r."currency", 0, 0, 0, 0, 0, 0,
      coalesce(sum(r."amount"), 0), count(*)
    from "refunds" r
    join "orders" o on o."id" = r."order_id"
    where o."channel_id" = ${channelId} and r."state" = 'settled' and r."amount" > 0
      and r."reverses_refund_id" is null
      and r."created_at" >= ${start} and r."created_at" < ${end}
    group by r."currency"
    on conflict ("day", "channel_id", "currency") do update set
      "refunded_amount" = excluded."refunded_amount",
      "refund_count" = excluded."refund_count"
  `)

const insertSoldProducts = (
  day: string,
  channelId: number,
  start: number,
  end: number,
): AtomicStatement =>
  sqlStatement(sql`
    insert into "stats_daily_products"
      ("day", "channel_id", "currency", "variant_id", "quantity", "net_amount", "refunded_quantity")
    select ${day}, o."channel_id", o."currency", ol."variant_id",
      coalesce(sum(ol."quantity"), 0), coalesce(sum(ol."unit_price_net" * ol."quantity"), 0), 0
    from "orders" o
    join "order_lines" ol on ol."order_id" = o."id"
    where o."channel_id" = ${channelId} and o."state" <> 'cancelled'
      and o."placed_at" >= ${start} and o."placed_at" < ${end}
    group by o."currency", ol."variant_id"
  `)

const upsertRefundedProducts = (
  day: string,
  channelId: number,
  start: number,
  end: number,
): AtomicStatement =>
  sqlStatement(sql`
    insert into "stats_daily_products"
      ("day", "channel_id", "currency", "variant_id", "quantity", "net_amount", "refunded_quantity")
    select ${day}, o."channel_id", r."currency", ol."variant_id", 0, 0,
      coalesce(sum(cast(json_extract(j.value, '$.quantity') as integer)), 0)
    from "refunds" r
    join "orders" o on o."id" = r."order_id"
    join "returns" ret on ret."id" = r."return_id"
    join json_each(ret."lines") j
    join "order_lines" ol
      on ol."id" = json_extract(j.value, '$.order_line_id') and ol."order_id" = o."id"
    where o."channel_id" = ${channelId} and r."state" = 'settled' and r."amount" > 0
      and r."reverses_refund_id" is null
      and r."created_at" >= ${start} and r."created_at" < ${end}
      and r."id" = (
        select min(r2."id") from "refunds" r2
        where r2."return_id" = r."return_id" and r2."state" = 'settled'
      )
    group by r."currency", ol."variant_id"
    on conflict ("day", "channel_id", "currency", "variant_id") do update set
      "refunded_quantity" = excluded."refunded_quantity"
  `)

const markOrderEvents = (channelId: number, start: number, end: number): AtomicStatement =>
  sqlStatement(sql`
    insert into "stats_applied_events" ("event_public_id")
    select ob."public_id"
    from "outbox" ob
    join "orders" o on o."public_id" = json_extract(ob."payload", '$.order')
    where ob."event" in ('order.placed', 'order.cancelled')
      and o."channel_id" = ${channelId}
      and o."placed_at" >= ${start} and o."placed_at" < ${end}
    on conflict do nothing
  `)

const markRefundEvents = (channelId: number, start: number, end: number): AtomicStatement =>
  sqlStatement(sql`
    insert into "stats_applied_events" ("event_public_id")
    select ob."public_id"
    from "outbox" ob
    join "refunds" r on r."public_id" = json_extract(ob."payload", '$.refund')
    join "orders" o on o."id" = r."order_id"
    where ob."event" = 'refund.settled'
      and o."channel_id" = ${channelId}
      and r."created_at" >= ${start} and r."created_at" < ${end}
      and r."state" = 'settled' and r."amount" > 0 and r."reverses_refund_id" is null
    on conflict do nothing
  `)

export async function rebuildDay(platform: Platform, input: RebuildDayInput): Promise<void> {
  const { channelId, day, timezone } = input
  const [start, end] = dayBounds(day, timezone)
  await platform.atomic([
    deleteSales(day, channelId),
    deleteProducts(day, channelId),
    insertSales(day, channelId, start, end),
    upsertRefundSales(day, channelId, start, end),
    insertSoldProducts(day, channelId, start, end),
    upsertRefundedProducts(day, channelId, start, end),
    markOrderEvents(channelId, start, end),
    markRefundEvents(channelId, start, end),
  ])
}
