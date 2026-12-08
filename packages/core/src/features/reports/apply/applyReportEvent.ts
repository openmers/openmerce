import { statsAppliedEvents } from "@openmers/db"
import { eq, sql } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../../platform"
import { sqlStatement } from "../../../platform"
import type { ProductDelta, SalesDelta } from "../delta/deltas"

const SALES_ADD = [
  "order_count",
  "gross",
  "discount",
  "net",
  "tax",
  "shipping",
  "refunded_amount",
  "refund_count",
] as const

const PRODUCT_ADD = ["quantity", "net_amount", "refunded_quantity"] as const

const columns = (names: readonly string[]) => sql.raw(names.map((n) => `"${n}"`).join(", "))

const additions = (names: readonly string[]) =>
  sql.raw(names.map((n) => `"${n}" = "${n}" + excluded."${n}"`).join(", "))

const notApplied = (eventPublicId: string) =>
  sql`not exists (select 1 from "stats_applied_events" where "event_public_id" = ${eventPublicId})`

function salesStatement(delta: SalesDelta, eventPublicId: string): AtomicStatement {
  return sqlStatement(sql`
    insert into "stats_daily_sales" ("day", "channel_id", "currency", ${columns(SALES_ADD)})
    select ${delta.day}, ${delta.channelId}, ${delta.currency},
      ${delta.orderCount}, ${delta.gross}, ${delta.discount}, ${delta.net},
      ${delta.tax}, ${delta.shipping}, ${delta.refundedAmount}, ${delta.refundCount}
    where ${notApplied(eventPublicId)}
    on conflict ("day", "channel_id", "currency") do update set ${additions(SALES_ADD)}
  `)
}

function productStatement(delta: ProductDelta, eventPublicId: string): AtomicStatement {
  return sqlStatement(sql`
    insert into "stats_daily_products" ("day", "channel_id", "currency", "variant_id",
      ${columns(PRODUCT_ADD)})
    select ${delta.day}, ${delta.channelId}, ${delta.currency}, ${delta.variantId},
      ${delta.quantity}, ${delta.netAmount}, ${delta.refundedQuantity}
    where ${notApplied(eventPublicId)}
    on conflict ("day", "channel_id", "currency", "variant_id") do update set ${additions(PRODUCT_ADD)}
  `)
}

/**
 * Applies one event's deltas and records the event id in the **same** `atomic()`.
 * Every delta write is guarded by "the event id is not applied yet" and the applied row is the
 * last statement, so a second delivery (including a concurrent one on SQLite's single writer)
 * adds nothing. A missing event is retried by the outbox.
 */
export async function applyReportEvent(
  ctx: { platform: Pick<Platform, "atomic" | "db"> },
  eventPublicId: string,
  sales: readonly SalesDelta[],
  products: readonly ProductDelta[],
): Promise<void> {
  if (await alreadyApplied(ctx.platform, eventPublicId)) return
  await ctx.platform.atomic([
    ...sales.map((delta) => salesStatement(delta, eventPublicId)),
    ...products.map((delta) => productStatement(delta, eventPublicId)),
    sqlStatement(
      sql`insert into "stats_applied_events" ("event_public_id") values (${eventPublicId})
        on conflict do nothing`,
    ),
  ])
}

export async function alreadyApplied(
  p: Pick<Platform, "db">,
  eventPublicId: string,
): Promise<boolean> {
  const [row] = await p.db
    .select({ id: statsAppliedEvents.eventPublicId })
    .from(statsAppliedEvents)
    .where(eq(statsAppliedEvents.eventPublicId, eventPublicId))
    .limit(1)
  return row !== undefined
}
