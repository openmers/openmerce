import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, type Harness, signedIn } from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

let n = 0

/** Signed-in cash-on-delivery order: placed, awaiting payment, stock reserved. */
async function unpaidOrder(h: Harness, email = "jane@example.com") {
  const c = await signedIn(h, email)
  await c.call("shop/cart/addLine", { variant: h.variant, quantity: 2 })
  const r = await c.call(
    "shop/checkout/reserve",
    { paymentMethod: "cod" },
    { "idempotency-key": `cancel-key-${++n}` },
  )
  return { c, orderId: r.json.order.id as string }
}

const reserved = (h: Harness) => h.one<number>("SELECT sum(reserved) FROM stock_levels")
const state = (h: Harness, id: string) =>
  h.one<string>("SELECT state FROM orders WHERE public_id = ?", id)

describe("shop order cancel", () => {
  it("cancels the customer's own unpaid order and releases its stock", async () => {
    const h = await commerceHarness(closers)
    const { c, orderId } = await unpaidOrder(h)
    expect(reserved(h)).toBe(2)

    const r = await c.call("shop/orders/cancel", { id: orderId })
    expect(r.status).toBe(200)
    expect(state(h, orderId)).toBe("cancelled")
    expect(reserved(h)).toBe(0)
    expect(h.one<number>("SELECT count(*) FROM outbox WHERE event = 'order.cancelled'")).toBe(1)
    const actor = h.one<string>("SELECT actor FROM order_events WHERE to_state = 'cancelled'")
    expect(JSON.parse(actor)).toMatchObject({ type: "customer" })
  })

  it("is 404 for another customer's order", async () => {
    const h = await commerceHarness(closers)
    const { orderId } = await unpaidOrder(h)
    const bob = await signedIn(h, "bob@example.com")

    expect((await bob.call("shop/orders/cancel", { id: orderId })).status).toBe(404)
    expect(state(h, orderId)).toBe("placed")
  })

  it("needs a session", async () => {
    const h = await commerceHarness(closers)
    const { orderId } = await unpaidOrder(h)
    expect((await h.client().call("shop/orders/cancel", { id: orderId })).status).toBe(401)
  })

  it("refuses an order with a settled or authorized payment", async () => {
    const h = await commerceHarness(closers)
    const { c, orderId } = await unpaidOrder(h)
    for (const paymentState of ["settled", "authorized"]) {
      h.run(
        `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
           created_at, updated_at) VALUES (?, (SELECT id FROM orders WHERE public_id = ?),
           (SELECT id FROM payment_methods LIMIT 1), 2000, 'USD', ?, 0, 0)`,
        `pay_c${++n}`,
        orderId,
        paymentState,
      )
      expect((await c.call("shop/orders/cancel", { id: orderId })).status).toBe(409)
      h.run("DELETE FROM payments")
    }
    expect(state(h, orderId)).toBe("placed")
    expect(reserved(h)).toBe(2)
  })

  it("refuses a shipped order", async () => {
    const h = await commerceHarness(closers)
    const { c, orderId } = await unpaidOrder(h)
    h.run("UPDATE orders SET fulfillment_status = 'fulfilled' WHERE public_id = ?", orderId)

    expect((await c.call("shop/orders/cancel", { id: orderId })).status).toBe(409)
    expect(state(h, orderId)).toBe("placed")
  })

  it("refuses a second cancel without releasing stock twice", async () => {
    const h = await commerceHarness(closers)
    const { c, orderId } = await unpaidOrder(h)

    const [a, b] = await Promise.all([
      c.call("shop/orders/cancel", { id: orderId }),
      c.call("shop/orders/cancel", { id: orderId }),
    ])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect((await c.call("shop/orders/cancel", { id: orderId })).status).toBe(409)
    expect(reserved(h)).toBe(0)
    expect(h.one<number>("SELECT count(*) FROM outbox WHERE event = 'order.cancelled'")).toBe(1)
  })
})
