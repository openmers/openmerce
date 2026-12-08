import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, type Harness, NOW, signedIn } from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

let n = 0

/** Delivered physical order owned by `customerId` (returns need a delivered fulfillment line). */
function deliveredOrder(h: Harness, customerId: number, qty: number) {
  h.run("UPDATE product_variants SET fulfillment_type = 'physical'")
  const variantId = h.one<number>("SELECT id FROM product_variants WHERE public_id = ?", h.variant)
  const locationId = h.one<number>("SELECT id FROM stock_locations LIMIT 1")
  const reservationId = h.run(
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
       status, expires_at, created_at, updated_at) VALUES (?, 0, 1, '{}',
       (SELECT id FROM payment_methods LIMIT 1), 'settled', ?, ?, ?)`,
    `rsv_r${++n}`,
    NOW,
    NOW,
    NOW,
  )
  const orderId = `ord_r${n}`
  h.run(
    `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
       subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status, lang,
       placed_at, updated_at) VALUES (?, ?, 1, ?, ?, 'USD', 2000, 400, 2400, 0, 0, 'paid', 'en', ?, ?)`,
    orderId,
    `R-${n}`,
    customerId,
    reservationId,
    NOW,
    NOW,
  )
  const lineId = `itm_r${n}`
  h.run(
    `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
       unit_price_gross, base_unit_price, quantity, stock_units, location_id)
     VALUES (?, (SELECT id FROM orders WHERE public_id = ?), ?, 'Item', 'SKU', 1000, 1200, 1000, ?, ?, ?)`,
    lineId,
    orderId,
    variantId,
    qty,
    qty,
    locationId,
  )
  const fulfillmentId = h.run(
    `INSERT INTO fulfillments (public_id, order_id, location_id, kind, state, handler_code,
       delivered_at, created_at, updated_at) VALUES (?, (SELECT id FROM orders WHERE public_id = ?),
       ?, 'physical', 'delivered', 'manual', ?, ?, ?)`,
    `ful_r${n}`,
    orderId,
    locationId,
    NOW,
    NOW,
    NOW,
  )
  h.run(
    "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, (SELECT id FROM order_lines WHERE public_id = ?), ?)",
    fulfillmentId,
    lineId,
    qty,
  )
  return { orderId, lineId }
}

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
