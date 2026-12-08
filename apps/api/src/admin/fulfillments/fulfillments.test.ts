import { issueGuestToken } from "@openmers/core"
import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, type Harness, NOW } from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

let n = 0

/** Paid physical order with reserved stock, inserted directly (no shipping step in the harness). */
function paidOrder(h: Harness, qty: number) {
  h.run("UPDATE product_variants SET fulfillment_type = 'physical'")
  const variantId = h.one<number>("SELECT id FROM product_variants WHERE public_id = ?", h.variant)
  const locationId = h.one<number>("SELECT id FROM stock_locations LIMIT 1")
  h.run(
    "UPDATE stock_levels SET reserved = ? WHERE variant_id = ? AND location_id = ?",
    qty,
    variantId,
    locationId,
  )
  const reservationId = h.run(
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
       status, expires_at, created_at, updated_at) VALUES (?, 0, 1, '{}',
       (SELECT id FROM payment_methods LIMIT 1), 'settled', ?, ?, ?)`,
    `rsv_t${++n}`,
    NOW,
    NOW,
    NOW,
  )
  h.run(
    `INSERT INTO stock_movements (variant_id, location_id, kind, quantity, units, ref_type, ref_id, created_at)
     VALUES (?, ?, 'reservation', ?, ?, 'reservation', ?, ?)`,
    variantId,
    locationId,
    qty,
    qty,
    reservationId,
    NOW,
  )
  const customerId = h.run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES (?, ?, ?, 'checkout', ?, ?)`,
    `cus_t${n}`,
    `t${n}@example.com`,
    `t${n}@example.com`,
    NOW,
    NOW,
  )
  const publicId = `ord_t${n}`
  h.run(
    `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
       subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status, lang,
       placed_at, updated_at) VALUES (?, ?, 1, ?, ?, 'USD', 2000, 400, 2400, 0, 0, 'paid', 'en', ?, ?)`,
    publicId,
    `T-${n}`,
    customerId,
    reservationId,
    NOW,
    NOW,
  )
  const linePublicId = `itm_t${n}`
  h.run(
    `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
       unit_price_gross, base_unit_price, quantity, stock_units, location_id)
     VALUES (?, (SELECT id FROM orders WHERE public_id = ?), ?, 'Item', 'SKU', 1000, 1200, 1000, ?, ?, ?)`,
    linePublicId,
    publicId,
    variantId,
    qty,
    qty,
    locationId,
  )
  return { orderId: publicId, lineId: linePublicId }
}

function onHand(h: Harness) {
  return h.one<number>(
    "SELECT on_hand FROM stock_levels WHERE variant_id = (SELECT id FROM product_variants WHERE public_id = ?)",
    h.variant,
  )
}

describe("admin fulfillments", () => {
  it("creates, lists and transitions a shipment; stock moves once", async () => {
    const h = await commerceHarness(closers)
    const { orderId, lineId } = paidOrder(h, 2)
    const a = await admin(h)

    const before = onHand(h)
    const created = await a.call("admin/fulfillments/create", {
      orderId,
      lines: [{ orderLineId: lineId, quantity: 1 }],
      carrier: "DHL",
      trackingNumber: "T-1",
    })
    expect(created.status).toBe(200)
    const id = created.json.id as string
    expect(onHand(h)).toBe(before - 1)

    const list = await a.call("admin/fulfillments/list", { orderId })
    expect(list.json.items).toHaveLength(1)
    expect(list.json.items[0]).toMatchObject({
      state: "pending",
      carrier: "DHL",
      trackingNumber: "T-1",
    })
    expect((await a.call("admin/orders/get", { id: orderId })).json.order.fulfillmentStatus).toBe(
      "partially_fulfilled",
    )

    expect((await a.call("admin/fulfillments/markShipped", { id })).status).toBe(200)
    expect((await a.call("admin/fulfillments/markDelivered", { id })).status).toBe(200)

    const restored = onHand(h)
    const second = await a.call("admin/fulfillments/create", {
      orderId,
      lines: [{ orderLineId: lineId, quantity: 1 }],
    })
    expect((await a.call("admin/fulfillments/cancel", { id: second.json.id })).status).toBe(200)
    expect(onHand(h)).toBe(restored)
  })

  it("rejects a second shipped call and reads another channel as 404", async () => {
    const h = await commerceHarness(closers)
    const { orderId, lineId } = paidOrder(h, 1)
    const a = await admin(h)
    const id = (
      await a.call("admin/fulfillments/create", {
        orderId,
        lines: [{ orderLineId: lineId, quantity: 1 }],
      })
    ).json.id as string

    expect((await a.call("admin/fulfillments/markShipped", { id })).status).toBe(200)
    expect((await a.call("admin/fulfillments/markShipped", { id })).status).toBe(409)

    h.run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES ('chn_2', 'other', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    h.run("UPDATE orders SET channel_id = 2 WHERE public_id = ?", orderId)
    expect((await a.call("admin/fulfillments/list", { orderId })).status).toBe(404)
  })

  it("shows shipment state in the customer order DTO", async () => {
    const h = await commerceHarness(closers)
    const { orderId, lineId } = paidOrder(h, 1)
    const a = await admin(h)
    const id = (
      await a.call("admin/fulfillments/create", {
        orderId,
        lines: [{ orderLineId: lineId, quantity: 1 }],
        carrier: "UPS",
      })
    ).json.id as string
    await a.call("admin/fulfillments/markShipped", { id, trackingNumber: "TRACK-9" })

    const token = await issueGuestToken({ platform: h.platform, now: NOW }, orderId)
    const c = h.client()
    const view = await c.call("shop/orders/guest", { token })
    expect(view.status).toBe(200)
    expect(view.json.order.fulfillments).toEqual([
      { state: "shipped", carrier: "UPS", trackingNumber: "TRACK-9", deliveredAt: null },
    ])
  })
})
