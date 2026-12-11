import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, type Harness, signedIn } from "../checkout/testHarness"
import { deliveredOrder } from "../returns/testOrder"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function customerId(h: Harness, email: string) {
  return h.one<number>("SELECT id FROM customers WHERE email_normalized = ?", email.toLowerCase())
}

describe("shop reorder", () => {
  it("refuses another customer's order", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const b = await signedIn(h, "b@example.com")
    const { orderId } = deliveredOrder(h, await customerId(h, "a@example.com"), 1)

    expect((await a.call("shop/reorder/apply", { orderId })).status).toBe(200)
    const foreign = await b.call("shop/reorder/apply", { orderId })
    expect(foreign.status).toBe(404)
    expect((await b.call("shop/cart/get", {})).json.cart).toBeNull()
  })

  it("adds the order's lines at the current price", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const { orderId } = deliveredOrder(h, await customerId(h, "a@example.com"), 2)
    // The old order stored 1200 gross; the cart must price from today's price list.
    h.run("UPDATE prices SET amount = 2500")

    const result = await a.call("shop/reorder/apply", { orderId })
    expect(result.status).toBe(200)
    expect(result.json).toEqual({ added: 1, skipped: [] })
    const cart = (await a.call("shop/cart/get", {})).json.cart
    expect(cart.lines[0]).toMatchObject({ name: "Pen", quantity: 2, unitPrice: 2500 })
  })

  it("skips a line whose stock ran out and names it", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const { orderId } = deliveredOrder(h, await customerId(h, "a@example.com"), 2)
    h.run("UPDATE stock_levels SET on_hand = 0")

    const result = await a.call("shop/reorder/apply", { orderId })
    expect(result.status).toBe(200)
    expect(result.json).toEqual({ added: 0, skipped: ["Item"] })
    expect((await a.call("shop/cart/get", {})).json.cart.lines).toEqual([])
  })
})
