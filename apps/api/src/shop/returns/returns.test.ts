import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, type Harness, NOW, signedIn } from "../checkout/testHarness"
import { deliveredOrder } from "./testOrder"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

let n = 0

async function customerId(h: Harness, email: string) {
  return h.one<number>("SELECT id FROM customers WHERE email_normalized = ?", email.toLowerCase())
}

const key = () => ({ "idempotency-key": `ret-key-${++n}-000` })

describe("shop returns", () => {
  it("lets only the order's customer request and list a return", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const b = await signedIn(h, "b@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "a@example.com"), 2)

    const own = await a.call(
      "shop/returns/request",
      { orderId, lines: [{ orderLineId: lineId, quantity: 1 }], kind: "other", reason: "wrong" },
      key(),
    )
    expect(own.status).toBe(200)
    expect((await a.call("shop/returns/list", { orderId })).json.items).toHaveLength(1)

    const foreign = await b.call(
      "shop/returns/request",
      { orderId, lines: [{ orderLineId: lineId, quantity: 1 }], kind: "other" },
      key(),
    )
    expect(foreign.status).toBe(404)
    expect((await b.call("shop/returns/list", { orderId })).status).toBe(404)
  })

  it("exposes the per-line returnable quantity on the order view", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "a@example.com"), 3)
    const returnable = async () =>
      (await a.call("shop/orders/get", { id: orderId })).json.order.lines[0].returnableQuantity

    expect(await returnable()).toBe(3)
    await a.call(
      "shop/returns/request",
      { orderId, lines: [{ orderLineId: lineId, quantity: 2 }], kind: "other" },
      key(),
    )
    expect(await returnable()).toBe(1)
    h.run(
      `INSERT INTO returns (public_id, order_id, lines, state, kind, created_at, updated_at)
       VALUES ('ret_rejected', (SELECT id FROM orders WHERE public_id = ?), ?, 'rejected', 'other', ?, ?)`,
      orderId,
      JSON.stringify([
        {
          order_line_id: h.one<number>("SELECT id FROM order_lines WHERE public_id = ?", lineId),
          quantity: 3,
          restockable: true,
        },
      ]),
      NOW,
      NOW,
    )
    expect(await returnable()).toBe(1)
  })

  it("runs request → admin approve → admin receive and restocks once", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "a@example.com"), 2)
    const id = (
      await a.call(
        "shop/returns/request",
        { orderId, lines: [{ orderLineId: lineId, quantity: 2 }], kind: "other" },
        key(),
      )
    ).json.id as string

    const adm = await admin(h)
    expect((await adm.call("admin/returns/list", { orderId })).json.items).toMatchObject([
      { id, orderId, state: "requested", kind: "other" },
    ])
    expect((await adm.call("admin/returns/approve", { id })).status).toBe(200)
    expect((await adm.call("admin/returns/get", { id })).json.return.state).toBe("approved")

    const before = h.one<number>(
      "SELECT on_hand FROM stock_levels WHERE variant_id = (SELECT id FROM product_variants WHERE public_id = ?)",
      h.variant,
    )
    expect((await adm.call("admin/returns/receive", { id })).status).toBe(200)
    expect(
      h.one<number>(
        "SELECT on_hand FROM stock_levels WHERE variant_id = (SELECT id FROM product_variants WHERE public_id = ?)",
        h.variant,
      ),
    ).toBe(before + 2)
    expect((await adm.call("admin/returns/receive", { id })).status).toBe(409)
  })

  it("reads another channel's return as 404 and never lists it", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "a@example.com"), 1)
    const id = (
      await a.call(
        "shop/returns/request",
        { orderId, lines: [{ orderLineId: lineId, quantity: 1 }], kind: "other" },
        key(),
      )
    ).json.id as string

    h.run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES ('chn_2', 'other', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    h.run("UPDATE orders SET channel_id = 2 WHERE public_id = ?", orderId)

    const adm = await admin(h)
    expect((await adm.call("admin/returns/get", { id })).status).toBe(404)
    expect((await adm.call("admin/returns/list", {})).json.items).toHaveLength(0)
    expect((await adm.call("admin/returns/list", { orderId })).status).toBe(404)
  })

  it("applies the admin's orders policy to every return endpoint", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "a@example.com"), 1)
    const id = (
      await a.call(
        "shop/returns/request",
        { orderId, lines: [{ orderLineId: lineId, quantity: 1 }], kind: "other" },
        key(),
      )
    ).json.id as string

    const adm = await admin(h)
    h.run(
      `INSERT INTO access_policies
         (public_id, name, admin_id, resource, condition, active, created_at, updated_at)
       VALUES ('pol_0000000001', 'test', (SELECT id FROM admin_users LIMIT 1), 'orders', ?, 1, ?, ?)`,
      JSON.stringify({ shipping_region: "XX" }),
      NOW,
      NOW,
    )

    expect((await adm.call("admin/returns/list", {})).json.items).toHaveLength(0)
    for (const path of ["get", "approve", "reject", "receive"]) {
      expect((await adm.call(`admin/returns/${path}`, { id })).status).toBe(404)
    }
    expect(h.one<string>("SELECT state FROM returns")).toBe("requested")
  })

  it("exposes the storefront-safe return settings read-only", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "a@example.com")
    const defaults = await a.call("shop/returns/settings")
    expect(defaults.status).toBe(200)
    expect(defaults.json).toEqual({
      maxDays: 14,
      description: "",
      customerCanRequest: true,
    })

    const adm = await admin(h)
    await adm.call("admin/returns/settings/update", {
      maxDays: 21,
      description: "21 days to return",
      customerCanRequest: false,
      autoApprove: true,
    })
    expect((await a.call("shop/returns/settings")).json).toEqual({
      maxDays: 21,
      description: "21 days to return",
      customerCanRequest: false,
    })
  })
})
