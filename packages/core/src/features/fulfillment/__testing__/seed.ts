import type Database from "better-sqlite3"

export const NOW = 1_700_000_000_000

/** Minimal paid physical order with reserved stock, plus a second order for the foreign-line case. */
export function seed(db: Database.Database) {
  let n = 0
  const run = (sql: string, ...args: unknown[]) =>
    Number(db.prepare(sql).run(...args).lastInsertRowid)
  const channel = run(
    `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
     VALUES ('chn_1', 'c1', 'USD', '["USD"]', '["en"]', ?, ?)`,
    NOW,
    NOW,
  )
  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const payment = run(
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES ('pm', 'pm', 0, 'manual', ?, ?)`,
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  const variant = run(
    `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
     VALUES ('var_1', ?, 'SKU-1', ?, ?, ?)`,
    product,
    tax,
    NOW,
    NOW,
  )
  const location = run(
    `INSERT INTO stock_locations (public_id, name, created_at, updated_at)
     VALUES ('loc_1', 'Main', ?, ?)`,
    NOW,
    NOW,
  )
  run(
    `INSERT INTO stock_levels (variant_id, location_id, on_hand, reserved, created_at, updated_at)
     VALUES (?, ?, 10, 5, ?, ?)`,
    variant,
    location,
    NOW,
    NOW,
  )
  run(
    `INSERT INTO stock_movements (variant_id, location_id, kind, quantity, units, ref_type, created_at)
     VALUES (?, ?, 'adjustment', 10, 10, 'manual', ?)`,
    variant,
    location,
    NOW,
  )
  const reservation = run(
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
       status, expires_at, created_at, updated_at) VALUES ('rsv_1', 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
    channel,
    payment,
    NOW,
    NOW,
    NOW,
  )
  run(
    `INSERT INTO stock_movements (variant_id, location_id, kind, quantity, units, ref_type, ref_id, created_at)
     VALUES (?, ?, 'reservation', 5, 5, 'reservation', ?, ?)`,
    variant,
    location,
    reservation,
    NOW,
  )
  const customer = run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES ('cus_1', 'c1@example.com', 'c1@example.com', 'checkout', ?, ?)`,
    NOW,
    NOW,
  )
  const order = (number: string, res: number) =>
    run(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status, lang,
         placed_at, updated_at) VALUES (?, ?, ?, ?, ?, 'USD', 3000, 600, 3600, 0, 0, 'paid', 'en', ?, ?)`,
      `ord_${++n}`,
      number,
      channel,
      customer,
      res,
      NOW,
      NOW,
    )
  const orderLine = (orderId: number, units: number) =>
    run(
      `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
         unit_price_gross, base_unit_price, quantity, stock_units, location_id)
       VALUES (?, ?, ?, 'Item', 'SKU', 1000, 1200, 1000, ?, ?, ?)`,
      `itm_${++n}`,
      orderId,
      variant,
      units,
      units,
      location,
    )
  const first = order("2026-1", reservation)
  const line = orderLine(first, 3)
  const otherReservation = run(
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
       status, expires_at, created_at, updated_at) VALUES ('rsv_2', 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
    channel,
    payment,
    NOW,
    NOW,
    NOW,
  )
  const second = order("2026-2", otherReservation)
  const foreignLine = orderLine(second, 1)
  return { channel, variant, location, reservation, order: first, line, foreignLine, run }
}
