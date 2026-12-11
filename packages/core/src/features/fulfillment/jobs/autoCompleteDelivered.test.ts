import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../__testing__/seed"
import { autoCompleteDelivered } from "./autoCompleteDelivered"

const DAY = 86_400_000

type Overrides = {
  state?: "placed" | "completed" | "cancelled"
  paymentStatus?: string
  fulfillmentStatus?: string
  stockException?: boolean
  deliveredAt?: number | null
  fulfillmentUpdatedAt?: number
  shippedQuantity?: number
  settledAmount?: number
}

function setup(getDb: () => Database.Database, overrides: Overrides = {}) {
  const s = seed(getDb())
  const db = getDb()
  const deliveredAt = overrides.deliveredAt === undefined ? NOW - 20 * DAY : overrides.deliveredAt
  const fulfillment = s.run(
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at)
     VALUES ('ful_1', ?, ?, 'physical', 'delivered', 'manual', ?, ?, ?)`,
    s.order,
    s.location,
    deliveredAt,
    NOW,
    overrides.fulfillmentUpdatedAt ?? NOW,
  )
  // the completion guard reads real shipments and settled money, not only the cached columns
  s.run(
    "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, ?)",
    fulfillment,
    s.line,
    overrides.shippedQuantity ?? 3,
  )
  s.run(
    `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
       created_at, updated_at)
     VALUES ('pay_1', ?, (SELECT id FROM payment_methods), ?, 'USD', 'settled', ?, ?)`,
    s.order,
    overrides.settledAmount ?? 3600,
    NOW,
    NOW,
  )
  s.run(
    `UPDATE orders SET state = ?, payment_status = ?, fulfillment_status = ?,
       stock_exception = ? WHERE id = ?`,
    overrides.state ?? "placed",
    overrides.paymentStatus ?? "paid",
    overrides.fulfillmentStatus ?? "delivered",
    overrides.stockException ? 1 : 0,
    s.order,
  )
  const platform = sqlitePlatform(db)
  const one = <T>(query: string, ...args: unknown[]) =>
    db
      .prepare(query)
      .pluck()
      .get(...args) as T
  const state = () => one<string>("SELECT state FROM orders WHERE id = ?", s.order)
  return { s, db, platform, one, state }
}

describeOnTargets("orders.auto_complete_delivered", (getDb) => {
  it("completes a delivered order once the return window has passed", async () => {
    const { s, platform, one, state } = setup(getDb)
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(1)
    expect(state()).toBe("completed")
    // the normal transition wrote the event row, the outbox event and the audit row
    expect(
      one<number>(
        "SELECT count(*) FROM order_events WHERE order_id = ? AND to_state = 'completed'",
        s.order,
      ),
    ).toBe(1)
    expect(one<number>("SELECT count(*) FROM outbox WHERE event = 'order.completed'")).toBe(1)
    expect(
      one<number>(
        "SELECT count(*) FROM audit_log WHERE entity_type = 'order' AND action = 'orders:write'",
      ),
    ).toBe(1)
  })

  it("keeps the order open inside the return window", async () => {
    const { platform, state } = setup(getDb, { deliveredAt: NOW - 1 * DAY })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("placed")
  })

  it("waits for a fully settled payment", async () => {
    const { platform, state } = setup(getDb, { paymentStatus: "authorized" })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("placed")
  })

  it("does not trust a cached paid status when settled money is short", async () => {
    const { platform, state } = setup(getDb, { settledAmount: 3000 })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("placed")
  })

  it("does not trust a cached delivered status when units are unshipped", async () => {
    const { platform, state } = setup(getDb, { shippedQuantity: 2 })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("placed")
  })

  it("waits for the fulfillment to be delivered", async () => {
    const { platform, state } = setup(getDb, { fulfillmentStatus: "fulfilled" })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("placed")
  })

  it("skips an order with a stock exception", async () => {
    const { platform, state } = setup(getDb, { stockException: true })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("placed")
  })

  it("skips an order with an open return", async () => {
    const { s, platform, state } = setup(getDb)
    s.run(
      `INSERT INTO returns (public_id, order_id, lines, kind, state, created_at, updated_at)
       VALUES ('ret_1', ?, '[]', 'other', 'requested', ?, ?)`,
      s.order,
      NOW,
      NOW,
    )
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("placed")
  })

  it("completes once a return is received or rejected", async () => {
    const { s, platform, state } = setup(getDb)
    s.run(
      `INSERT INTO returns (public_id, order_id, lines, kind, state, created_at, updated_at)
       VALUES ('ret_1', ?, '[]', 'other', 'received', ?, ?)`,
      s.order,
      NOW,
      NOW,
    )
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(1)
    expect(state()).toBe("completed")
  })

  it("falls back to the fulfillment update when delivered_at is missing", async () => {
    const { platform, state } = setup(getDb, {
      deliveredAt: null,
      fulfillmentUpdatedAt: NOW - 20 * DAY,
    })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(1)
    expect(state()).toBe("completed")
  })

  it("uses the channel return window", async () => {
    const { s, platform, state } = setup(getDb, { deliveredAt: NOW - 3 * DAY })
    s.run(
      `INSERT INTO settings (scope, scope_id, key, value, created_at, updated_at)
       VALUES ('channel', ?, 'returns.maxDays', '2', ?, ?)`,
      s.channel,
      NOW,
      NOW,
    )
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(1)
    expect(state()).toBe("completed")
  })

  it("is idempotent", async () => {
    const { platform, state } = setup(getDb)
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(1)
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("completed")
  })

  it("leaves a cancelled order alone", async () => {
    const { platform, state } = setup(getDb, { state: "cancelled" })
    expect(await autoCompleteDelivered(platform, { now: NOW })).toBe(0)
    expect(state()).toBe("cancelled")
  })
})
