import { describe, expect, it } from "vitest"
import { leakGate } from "./leakGate"

describe("leakGate", () => {
  it("returns no violations for a clean nested payload", () => {
    const payload = {
      id: "ord_0000000001",
      customer_id: "cus_0000000001",
      items: [
        { productId: "prod_0000000001", quantity: 2, price: { amount: 1000, currency: "USD" } },
        { productId: "prod_0000000002", quantity: 1 },
      ],
      meta: { nested: { channel_id: "chn_0000000001", note: "plain text" } },
    }
    expect(leakGate(payload)).toEqual([])
  })

  it("flags numeric ids under id, *_id and *Id at any depth", () => {
    const violations = leakGate({
      id: 1,
      order: { customer_id: 5 },
      items: [{ variantId: 9 }, { ok: "itm_0000000001" }],
    })
    expect(violations).toEqual([
      { path: "id", reason: "numeric_id" },
      { path: "order.customer_id", reason: "numeric_id" },
      { path: "items[0].variantId", reason: "numeric_id" },
    ])
  })

  it("flags a string id without a known public id prefix", () => {
    expect(leakGate({ product_id: "12345" })).toEqual([
      { path: "product_id", reason: "wrong_prefix" },
    ])
    expect(leakGate({ items: [{ id: "uuid-abc" }] })).toEqual([
      { path: "items[0].id", reason: "wrong_prefix" },
    ])
  })

  it("flags a prefix that does not match the expected one for the key", () => {
    const payload = { order_id: "prod_0000000001", customer_id: "cus_0000000002" }
    expect(leakGate(payload, { order_id: "ord_", customer_id: "cus" })).toEqual([
      { path: "order_id", reason: "wrong_prefix" },
    ])
  })

  it("flags any string that starts with a token prefix, at any depth", () => {
    const payload = {
      id: "ord_0000000001",
      tokens: ["otk_0000000001"],
      nested: { key: { value: "omk_secretvalue" } },
    }
    expect(leakGate(payload)).toEqual([
      { path: "tokens[0]", reason: "token" },
      { path: "nested.key.value", reason: "token" },
    ])
  })

  it("does not treat ordinary numeric fields as leaks", () => {
    expect(leakGate({ quantity: 2, total: { amount: 1000, currency: "USD" } })).toEqual([])
  })
})
