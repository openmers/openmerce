import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { ANONYMOUS_ACTOR } from "../../../ctx"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../../fulfillment/__testing__/seed"
import { applyTransition } from "./applyTransition"
import { transitionOrder } from "./transitionOrder"

// The seeded order totals 3600 and has one physical line of 3 units.
function setup(db: Database.Database) {
  const s = seed(db)
  const platform = sqlitePlatform(db)
  const one = <T>(query: string, ...args: unknown[]) =>
    db
      .prepare(query)
      .pluck()
      .get(...args) as T
  const publicId = one<string>("SELECT public_id FROM orders WHERE id = ?", s.order)
  const pay = (amount: number, state = "settled") =>
    s.run(
      `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
         created_at, updated_at)
       VALUES (?, ?, (SELECT id FROM payment_methods), ?, 'USD', ?, ?, ?)`,
      `pay_${amount}_${state}`,
      s.order,
      amount,
      state,
      NOW,
      NOW,
    )
  const ship = (quantity: number, state = "shipped") => {
    const fulfillment = s.run(
      `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
         created_at, updated_at) VALUES (?, ?, ?, 'physical', ?, 'manual', ?, ?)`,
      `ful_${quantity}_${state}`,
      s.order,
      s.location,
      state,
      NOW,
      NOW,
    )
    s.run(
      "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, ?)",
      fulfillment,
      s.line,
      quantity,
    )
  }
  const ctx = {
    platform,
    now: NOW,
    actor: ANONYMOUS_ACTOR,
    requestId: "test",
    channelId: s.channel,
  }
  const complete = () => transitionOrder(ctx, { orderPublicId: publicId, to: "completed" })
  const state = () => one<string>("SELECT state FROM orders WHERE id = ?", s.order)
  const events = () => one<number>("SELECT count(*) FROM order_events WHERE order_id = ?", s.order)
  return { s, ctx, publicId, pay, ship, complete, state, events }
}

describeOnTargets("orders.complete guard", (getDb) => {
  it("completes a fully paid order once every physical unit is shipped", async () => {
    const t = setup(getDb())
    t.pay(3600)
    t.ship(2)
    t.ship(1, "delivered")
    expect(await t.complete()).toBe(true)
    expect(t.state()).toBe("completed")
  })

  it("refuses an order that is not fully paid", async () => {
    const t = setup(getDb())
    t.ship(3)
    t.pay(3600, "authorized")
    t.pay(1000)
    await expect(t.complete()).rejects.toThrow("not fully paid")
    expect(t.state()).toBe("placed")
    expect(t.events()).toBe(0)
  })

  it("refuses an order with units left to ship; cancelled shipments do not count", async () => {
    const t = setup(getDb())
    t.pay(3600)
    t.ship(2)
    t.ship(1, "cancelled")
    await expect(t.complete()).rejects.toThrow("not been shipped")
    expect(t.state()).toBe("placed")
  })

  it("lets a refund after full payment and removed units complete", async () => {
    const t = setup(getDb())
    t.pay(3600)
    t.s.run("UPDATE payments SET refunded_amount = 1200")
    t.s.run("UPDATE order_lines SET quantity = 2, stock_units = 2 WHERE id = ?", t.s.line)
    t.ship(2)
    expect(await t.complete()).toBe(true)
  })

  it("does not wait for digital lines, removed units or a zero total", async () => {
    const t = setup(getDb())
    t.s.run("UPDATE order_lines SET fulfillment_type = 'digital' WHERE id = ?", t.s.line)
    t.s.run("UPDATE orders SET total_gross = 0 WHERE id = ?", t.s.order)
    expect(await t.complete()).toBe(true)
  })

  it("re-checks inside the write, so a stale read cannot complete", async () => {
    const t = setup(getDb())
    t.ship(3)
    // the caller believes the order is ready; the guarded write still sees it unpaid
    const moved = await applyTransition(t.ctx, {
      orderPublicId: t.publicId,
      from: "placed",
      to: "completed",
    })
    expect(moved).toBe(false)
    expect(t.state()).toBe("placed")
    expect(t.events()).toBe(0)
  })
})
