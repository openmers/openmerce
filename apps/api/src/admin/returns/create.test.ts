import { afterEach, describe, expect, it } from "vitest"
import {
  admin,
  commerceHarness,
  type Harness,
  NOW,
  signedIn,
} from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

let n = 0
const DAY = 24 * 60 * 60 * 1000
const key = () => ({ "idempotency-key": `ret-create-${++n}-000` })

/** Delivered physical order owned by `customerId`; a return needs a delivered fulfillment line. */
function deliveredOrder(h: Harness, customerId: number, qty: number) {
  h.run("UPDATE product_variants SET fulfillment_type = 'physical'")
  const variantId = h.one<number>("SELECT id FROM product_variants WHERE public_id = ?", h.variant)
  const locationId = h.one<number>("SELECT id FROM stock_locations LIMIT 1")
  const reservationId = h.run(
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
       status, expires_at, created_at, updated_at) VALUES (?, 0, 1, '{}',
       (SELECT id FROM payment_methods LIMIT 1), 'settled', ?, ?, ?)`,
    `rsv_c${++n}`,
    NOW,
    NOW,
    NOW,
  )
  const orderId = `ord_c${n}`
  h.run(
    `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
       subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status, lang,
       placed_at, updated_at) VALUES (?, ?, 1, ?, ?, 'USD', 2000, 400, 2400, 0, 0, 'paid', 'en', ?, ?)`,
    orderId,
    `C-${n}`,
    customerId,
    reservationId,
    NOW,
    NOW,
  )
  const lineId = `itm_c${n}`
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
    `ful_c${n}`,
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

describe("admin return create", () => {
  it("creates a requested return and can approve it right away", async () => {
    const h = await commerceHarness(closers)
    await signedIn(h, "create@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "create@example.com"), 2)
    const adm = await admin(h)

    const created = await adm.call("admin/returns/create", {
      orderId,
      lines: [{ orderLineId: lineId, quantity: 1 }],
      kind: "other",
      reason: "damaged",
    })
    expect(created.status).toBe(200)
    const id = created.json.id as string
    expect((await adm.call("admin/returns/get", { id })).json.return).toMatchObject({
      id,
      orderId,
      state: "requested",
      reason: "damaged",
    })

    const approved = await adm.call("admin/returns/create", {
      orderId,
      lines: [{ orderLineId: lineId, quantity: 1 }],
      kind: "other",
      autoApprove: true,
    })
    expect(approved.status).toBe(200)
    expect((await adm.call("admin/returns/get", { id: approved.json.id })).json.return.state).toBe(
      "approved",
    )
  })

  it("opens a return outside the customer window even when the shop forbids requests", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "late@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "late@example.com"), 1)
    const adm = await admin(h)
    await adm.call("admin/returns/settings/update", { maxDays: 1, customerCanRequest: false })
    h.run("UPDATE fulfillments SET delivered_at = ?", NOW - 10 * DAY)

    const shop = await a.call(
      "shop/returns/request",
      { orderId, lines: [{ orderLineId: lineId, quantity: 1 }], kind: "other" },
      key(),
    )
    expect(shop.status).toBe(403)

    const created = await adm.call("admin/returns/create", {
      orderId,
      lines: [{ orderLineId: lineId, quantity: 1 }],
      kind: "other",
    })
    expect(created.status).toBe(200)
    expect((await adm.call("admin/returns/get", { id: created.json.id })).json.return.state).toBe(
      "requested",
    )
  })

  it("rejects a quantity beyond the delivered amount minus earlier returns", async () => {
    const h = await commerceHarness(closers)
    await signedIn(h, "over@example.com")
    const { orderId, lineId } = deliveredOrder(h, await customerId(h, "over@example.com"), 2)

    const adm = await admin(h)
    expect(
      (
        await adm.call("admin/returns/create", {
          orderId,
          lines: [{ orderLineId: lineId, quantity: 1 }],
          kind: "other",
        })
      ).status,
    ).toBe(200)
    const over = await adm.call("admin/returns/create", {
      orderId,
      lines: [{ orderLineId: lineId, quantity: 2 }],
      kind: "other",
    })
    expect(over.status).toBe(400)
  })

  it("hides an order outside the admin's channel and policy scope", async () => {
    const h = await commerceHarness(closers)
    await signedIn(h, "scope@example.com")
    const customer = await customerId(h, "scope@example.com")
    const other = deliveredOrder(h, customer, 1)
    const own = deliveredOrder(h, customer, 1)
    const adm = await admin(h)

    h.run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES ('chn_c2', 'other', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    h.run("UPDATE orders SET channel_id = 2 WHERE public_id = ?", other.orderId)
    expect(
      (
        await adm.call("admin/returns/create", {
          orderId: other.orderId,
          lines: [{ orderLineId: other.lineId, quantity: 1 }],
          kind: "other",
        })
      ).status,
    ).toBe(404)

    h.run(
      `INSERT INTO access_policies
         (public_id, name, admin_id, resource, condition, active, created_at, updated_at)
       VALUES ('pol_create_0001', 'test', (SELECT id FROM admin_users LIMIT 1), 'orders', ?, 1, ?, ?)`,
      JSON.stringify({ shipping_region: "XX" }),
      NOW,
      NOW,
    )
    expect(
      (
        await adm.call("admin/returns/create", {
          orderId: own.orderId,
          lines: [{ orderLineId: own.lineId, quantity: 1 }],
          kind: "other",
        })
      ).status,
    ).toBe(404)
  })
})
