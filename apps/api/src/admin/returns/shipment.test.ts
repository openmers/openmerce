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
const key = () => ({ "idempotency-key": `ret-ship-${++n}-000` })

/** Delivered physical order owned by `customerId`, so the customer can open a return. */
function deliveredOrder(h: Harness, customerId: number, qty: number) {
  h.run("UPDATE product_variants SET fulfillment_type = 'physical'")
  const variantId = h.one<number>("SELECT id FROM product_variants WHERE public_id = ?", h.variant)
  const locationId = h.one<number>("SELECT id FROM stock_locations LIMIT 1")
  const reservationId = h.run(
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
       status, expires_at, created_at, updated_at) VALUES (?, 0, 1, '{}',
       (SELECT id FROM payment_methods LIMIT 1), 'settled', ?, ?, ?)`,
    `rsv_s${++n}`,
    NOW,
    NOW,
    NOW,
  )
  const orderId = `ord_s${n}`
  h.run(
    `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
       subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status, lang,
       placed_at, updated_at) VALUES (?, ?, 1, ?, ?, 'USD', 2000, 400, 2400, 0, 0, 'paid', 'en', ?, ?)`,
    orderId,
    `S-${n}`,
    customerId,
    reservationId,
    NOW,
    NOW,
  )
  const lineId = `itm_s${n}`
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
    `ful_s${n}`,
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

describe("admin return shipment", () => {
  it("fills the return shipment forward and exposes it on the return view", async () => {
    const h = await commerceHarness(closers)
    const a = await signedIn(h, "ship@example.com")
    const customer = h.one<number>(
      "SELECT id FROM customers WHERE email_normalized = ?",
      "ship@example.com",
    )
    const { orderId, lineId } = deliveredOrder(h, customer, 1)
    const id = (
      await a.call(
        "shop/returns/request",
        { orderId, lines: [{ orderLineId: lineId, quantity: 1 }], kind: "other" },
        key(),
      )
    ).json.id as string

    const adm = await admin(h)
    expect((await adm.call("admin/returns/setShipment", { id, status: "awaiting" })).status).toBe(
      409,
    )
    expect((await adm.call("admin/returns/approve", { id })).status).toBe(200)
    expect((await adm.call("admin/returns/get", { id })).json.return.shipmentStatus).toBe(
      "awaiting",
    )

    expect(
      (
        await adm.call("admin/returns/setShipment", {
          id,
          returnCode: "RMA-1",
          status: "awaiting",
        })
      ).status,
    ).toBe(200)
    expect(
      (
        await adm.call("admin/returns/setShipment", {
          id,
          carrier: "Post",
          trackingNumber: "TRK-1",
          status: "shipped",
        })
      ).status,
    ).toBe(200)
    expect((await adm.call("admin/returns/setShipment", { id, status: "awaiting" })).status).toBe(
      409,
    )
    expect((await adm.call("admin/returns/setShipment", { id, status: "delivered" })).status).toBe(
      200,
    )
    expect((await adm.call("admin/returns/get", { id })).json.return).toMatchObject({
      returnCode: "RMA-1",
      shipmentStatus: "delivered",
      shipmentCarrier: "Post",
      trackingNumber: "TRK-1",
    })
  })
})
