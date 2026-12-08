import { describeOnTargets } from "@openmers/test-utils"
import { sql } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlStatement } from "../../platform"
import { cancelOrder } from "../orders"
import { DAY, deliver, NOW, placeOrder, productRow, salesRow, seed } from "./__testing__/fixtures"

/** Minimal refundable handler for `cancelOrder` (the test-utils fake is not typed as core's). */
function fakeRefund() {
  return {
    code: "fake",
    kind: "hosted" as const,
    async refund() {
      return { ok: true as const, providerRefundId: "re_1" }
    },
  } as never
}

describeOnTargets("reports", (getDb) => {
  it("a real order.placed event applied twice counts once", async () => {
    const s = seed(getDb())
    const { platform } = await placeOrder(s, "USD", 2, 1000, 1200)

    await deliver(s, { platform, now: NOW }, "order.placed", 2)

    expect(salesRow(s, "USD")).toMatchObject({
      day: DAY,
      order_count: 1,
      gross: 2400,
      discount: 0,
      net: 2000,
      tax: 400,
      shipping: 0,
      refunded_amount: 0,
      refund_count: 0,
    })
    expect(productRow(s, "USD")).toMatchObject({
      quantity: 2,
      net_amount: 2000,
      refunded_quantity: 0,
    })
  })

  it("cancel plus refund reverses the sale once and books the refund", async () => {
    const s = seed(getDb())
    const { platform, orderPublicId } = await placeOrder(s, "USD", 2, 1000, 1200)
    const result = await cancelOrder(
      {
        platform,
        now: NOW,
        actor: { type: "admin", id: 1, permissions: new Set() },
        requestId: "req",
        channelId: s.channel,
      },
      { orderPublicId, reason: "test", methodOf: () => ({ handler: fakeRefund(), args: {} }) },
    )
    expect(result.cancelled).toBe(true)
    expect(result.refunds.map((r) => r.state)).toEqual(["settled"])

    const ctx = { platform, now: NOW }
    await deliver(s, ctx, "order.placed")
    await deliver(s, ctx, "order.cancelled", 2)
    await deliver(s, ctx, "refund.settled", 2)

    expect(salesRow(s, "USD")).toMatchObject({
      order_count: 0,
      gross: 0,
      net: 0,
      tax: 0,
      refunded_amount: 2400,
      refund_count: 1,
    })
    expect(productRow(s, "USD")).toMatchObject({
      quantity: 0,
      net_amount: 0,
      refunded_quantity: 0,
    })
  })

  it("counts returned units from the return lines", async () => {
    const s = seed(getDb())
    const { platform, orderPublicId } = await placeOrder(s, "USD", 2, 1000, 1200)
    await cancelOrder(
      {
        platform,
        now: NOW,
        actor: { type: "admin", id: 1, permissions: new Set() },
        requestId: "req",
        channelId: s.channel,
      },
      { orderPublicId, methodOf: () => ({ handler: fakeRefund(), args: {} }) },
    )
    await platform.atomic([
      sqlStatement(sql`insert into "returns" ("public_id", "order_id", "lines", "kind", "created_at", "updated_at")
        select 'ret_1', o."id", json_array(json_object('order_line_id', l."id", 'quantity', 1,
          'restockable', json('true'))), 'other', ${NOW}, ${NOW}
        from "orders" o join "order_lines" l on l."order_id" = o."id"`),
      sqlStatement(sql`update "refunds" set "return_id" = (select "id" from "returns")`),
    ])

    await deliver(s, { platform, now: NOW }, "refund.settled", 2)

    expect(productRow(s, "USD")?.refunded_quantity).toBe(1)
  })

  it("keeps two currencies in separate rows", async () => {
    const s = seed(getDb())
    const usd = await placeOrder(s, "USD", 2, 1000, 1200)
    const eur = await placeOrder(s, "EUR", 1, 1000, 1200)
    await deliver(s, { platform: usd.platform, now: NOW }, "order.placed", 1, usd.orderPublicId)
    await deliver(s, { platform: eur.platform, now: NOW }, "order.placed", 1, eur.orderPublicId)

    expect(salesRow(s, "USD")?.gross).toBe(2400)
    expect(salesRow(s, "EUR")?.gross).toBe(1200)
    expect(eur.orderPublicId).not.toBe(usd.orderPublicId)
  })
})
