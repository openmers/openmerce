import { describeOnTargets } from "@openmers/test-utils"
import { sql } from "drizzle-orm"
import { expect, it } from "vitest"
import { type Platform, sqlStatement } from "../../../platform"
import { cancelOrder } from "../../orders"
import { DAY, deliver, NOW, placeOrder, type Seed, salesRow, seed } from "../__testing__/fixtures"
import { rebuildDay } from "./rebuildDay"

const TIMEZONE = "Europe/Istanbul"

/** Minimal refundable handler for `cancelOrder`. */
function fakeRefund() {
  return {
    code: "fake",
    kind: "hosted" as const,
    async refund() {
      return { ok: true as const, providerRefundId: "re_1" }
    },
  } as never
}

function summary(s: Seed): { sales: unknown[]; products: unknown[] } {
  const sales = s.db
    .prepare(`SELECT * FROM stats_daily_sales WHERE day = ? AND channel_id = ? ORDER BY currency`)
    .all(DAY, s.channel)
  const products = s.db
    .prepare(
      `SELECT * FROM stats_daily_products WHERE day = ? AND channel_id = ?
       ORDER BY currency, variant_id`,
    )
    .all(DAY, s.channel)
  return { sales, products }
}

async function cancelAndReturn(s: Seed, platform: Platform, orderPublicId: string) {
  await cancelOrder(
    {
      platform,
      now: NOW,
      actor: { type: "admin", id: 1, permissions: new Set() },
      requestId: "req",
      channelId: s.channel,
    },
    { orderPublicId, reason: "test", methodOf: () => ({ handler: fakeRefund(), args: {} }) },
  )
  await platform.atomic([
    sqlStatement(sql`insert into "returns" ("public_id", "order_id", "lines", "kind", "created_at", "updated_at")
      select 'ret_1', o."id", json_array(json_object('order_line_id', l."id", 'quantity', 1,
        'restockable', json('true'))), 'other', ${NOW}, ${NOW}
      from "orders" o join "order_lines" l on l."order_id" = o."id"`),
    sqlStatement(sql`update "refunds" set "return_id" = (select "id" from "returns")`),
  ])
}

describeOnTargets("reports.rebuild", (getDb) => {
  it("marks a pending event applied so a later delivery counts once", async () => {
    const s = seed(getDb())
    const { platform } = await placeOrder(s, "USD", 2, 1000, 1200)

    await rebuildDay(platform, { channelId: s.channel, day: DAY, timezone: TIMEZONE, now: NOW })
    expect(salesRow(s, "USD")).toMatchObject({ order_count: 1, gross: 2400, net: 2000, tax: 400 })

    // The order.placed row is still pending in the outbox; delivering it must add nothing.
    await deliver(s, { platform, now: NOW }, "order.placed")
    expect(salesRow(s, "USD")?.order_count).toBe(1)
    expect(salesRow(s, "USD")?.gross).toBe(2400)
  })

  it("matches the incremental result for order, cancel and return refund", async () => {
    const s = seed(getDb())
    const { platform, orderPublicId } = await placeOrder(s, "USD", 2, 1000, 1200)
    await cancelAndReturn(s, platform, orderPublicId)

    const ctx = { platform, now: NOW }
    await deliver(s, ctx, "order.placed")
    await deliver(s, ctx, "order.cancelled", 2)
    await deliver(s, ctx, "refund.settled", 2)
    const incremental = summary(s)

    await rebuildDay(platform, { channelId: s.channel, day: DAY, timezone: TIMEZONE, now: NOW })
    expect(summary(s)).toEqual(incremental)
  })
})
