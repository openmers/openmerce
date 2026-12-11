import { type Harness, NOW } from "../checkout/testHarness"

let n = 0

/** Delivered physical order owned by `customerId` (returns need a delivered fulfillment line). */
export function deliveredOrder(h: Harness, customerId: number, qty: number) {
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
