import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../__testing__/seed"
import { createFulfillment } from "../create/createFulfillment"
import { cancelFulfillment } from "./cancelFulfillment"
import { markDelivered } from "./markDelivered"
import { markShipped } from "./markShipped"

describeOnTargets("fulfillment state", (getDb) => {
  const setup = () => {
    const s = seed(getDb())
    const ctx = {
      platform: sqlitePlatform(getDb()),
      now: NOW,
      actor: { type: "admin" as const, id: 1, permissions: new Set<string>() },
      requestId: "req-1",
      channelId: s.channel,
    }
    const one = <T>(sql: string, ...args: unknown[]) =>
      getDb()
        .prepare(sql)
        .pluck()
        .get(...args) as T
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    const fulfill = (quantity: number) =>
      createFulfillment(ctx, { orderPublicId, lines: [{ id: s.line, quantity }] })
    return { s, ctx, one, fulfill }
  }

  it("delivers a shipment and sets delivered_at", async () => {
    const { s, ctx, one, fulfill } = setup()
    const { publicId } = await fulfill(3)
    await markShipped(ctx, { fulfillmentPublicId: publicId })
    expect(one<string>("SELECT state FROM fulfillments WHERE public_id = ?", publicId)).toBe(
      "shipped",
    )
    await markDelivered(ctx, { fulfillmentPublicId: publicId })
    expect(one<string>("SELECT state FROM fulfillments WHERE public_id = ?", publicId)).toBe(
      "delivered",
    )
    expect(one<number>("SELECT delivered_at FROM fulfillments WHERE public_id = ?", publicId)).toBe(
      NOW,
    )
    expect(one<string>("SELECT fulfillment_status FROM orders WHERE id = ?", s.order)).toBe(
      "delivered",
    )
  })

  it("a second shipped call loses the race", async () => {
    const { ctx, fulfill } = setup()
    const { publicId } = await fulfill(1)
    const results = await Promise.allSettled([
      markShipped(ctx, { fulfillmentPublicId: publicId }),
      markShipped(ctx, { fulfillmentPublicId: publicId }),
    ])
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1)
  })

  it("cancelling a pending shipment restores stock", async () => {
    const { s, ctx, one, fulfill } = setup()
    const { publicId } = await fulfill(2)
    expect(one<number>("SELECT on_hand FROM stock_levels WHERE variant_id = ?", s.variant)).toBe(8)
    await cancelFulfillment(ctx, { fulfillmentPublicId: publicId })
    expect(one<string>("SELECT state FROM fulfillments WHERE public_id = ?", publicId)).toBe(
      "cancelled",
    )
    expect(one<number>("SELECT on_hand FROM stock_levels WHERE variant_id = ?", s.variant)).toBe(10)
    expect(one<number>("SELECT sum(units) FROM stock_movements WHERE kind = 'return'")).toBe(2)
    expect(one<string>("SELECT fulfillment_status FROM orders WHERE id = ?", s.order)).toBe(
      "unfulfilled",
    )
  })
})
