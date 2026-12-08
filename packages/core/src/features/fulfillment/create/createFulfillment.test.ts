import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../__testing__/seed"
import { FulfillmentError } from "../types"
import { createFulfillment } from "./createFulfillment"

describeOnTargets("createFulfillment", (getDb) => {
  const setup = () => {
    const s = seed(getDb())
    const platform = sqlitePlatform(getDb())
    const ctx = {
      platform,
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
    return { s, ctx, one }
  }

  it("fulfills part of an order: stock, movement, derived status, event and audit", async () => {
    const { s, ctx, one } = setup()
    const { publicId } = await createFulfillment(ctx, {
      orderPublicId: one<string>("SELECT public_id FROM orders WHERE id = ?", s.order),
      lines: [{ id: s.line, quantity: 2 }],
      carrier: "DHL",
      trackingNumber: "T-1",
    })

    expect(one<string>("SELECT state FROM fulfillments WHERE public_id = ?", publicId)).toBe(
      "pending",
    )
    expect(
      one<number>("SELECT quantity FROM fulfillment_lines WHERE order_line_id = ?", s.line),
    ).toBe(2)
    expect(one<number>("SELECT on_hand FROM stock_levels WHERE variant_id = ?", s.variant)).toBe(8)
    expect(one<number>("SELECT reserved FROM stock_levels WHERE variant_id = ?", s.variant)).toBe(3)
    expect(one<number>("SELECT sum(units) FROM stock_movements WHERE kind = 'sale'")).toBe(-2)
    expect(one<string>("SELECT fulfillment_status FROM orders WHERE id = ?", s.order)).toBe(
      "partially_fulfilled",
    )
    expect(one<number>("SELECT count(*) FROM outbox WHERE event = 'order.fulfilled'")).toBe(1)
    expect(one<number>("SELECT count(*) FROM audit_log WHERE entity_type = 'fulfillment'")).toBe(1)

    await createFulfillment(ctx, {
      orderPublicId: one<string>("SELECT public_id FROM orders WHERE id = ?", s.order),
      lines: [{ id: s.line, quantity: 1 }],
    })
    expect(one<string>("SELECT fulfillment_status FROM orders WHERE id = ?", s.order)).toBe(
      "fulfilled",
    )
  })

  it("rejects a quantity above the remaining amount", async () => {
    const { s, ctx, one } = setup()
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    await expect(
      createFulfillment(ctx, { orderPublicId, lines: [{ id: s.line, quantity: 4 }] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(one<number>("SELECT count(*) FROM fulfillments")).toBe(0)
  })

  it("rejects a line that belongs to another order", async () => {
    const { s, ctx, one } = setup()
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    await expect(
      createFulfillment(ctx, { orderPublicId, lines: [{ id: s.foreignLine, quantity: 1 }] }),
    ).rejects.toBeInstanceOf(FulfillmentError)
    expect(one<number>("SELECT count(*) FROM fulfillments")).toBe(0)
  })

  it("rejects a cancelled order", async () => {
    const { s, ctx, one } = setup()
    getDb().prepare("UPDATE orders SET state = 'cancelled' WHERE id = ?").run(s.order)
    const orderPublicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
    await expect(
      createFulfillment(ctx, { orderPublicId, lines: [{ id: s.line, quantity: 1 }] }),
    ).rejects.toMatchObject({ code: "NOT_FULFILLABLE" })
  })
})
