import type Database from "better-sqlite3"
import { sqlitePlatform } from "../../../__testing__/sqlitePlatform"
import { createDefaultChannel, loadChannels } from "../../../channels"
import type { OrderAdminCtx } from "../../transitions/transitionOrder"
import { applyAmendment } from "../applyAmendment"
import type { AmendmentEdit } from "../types"

export const NOW = 1_700_000_000_000

/** A placed 2 x 1000 order whose 2 units are reserved at one location (stock 10). */
export async function stockSeed(getDb: () => Database.Database) {
  const conn = getDb()
  const platform = sqlitePlatform(conn)
  await createDefaultChannel(platform, { publicId: "chn_st", code: "main", domain: "s.test" }, NOW)
  const channel = (await loadChannels(platform))[0]
  if (!channel) throw new Error("channel missing")
  const run = (text: string, ...args: unknown[]) =>
    Number(conn.prepare(text).run(...args).lastInsertRowid)
  const one = (text: string, ...args: unknown[]) =>
    conn
      .prepare(text)
      .pluck()
      .get(...args)

  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_st', ?, ?)",
    NOW,
    NOW,
  )
  const variant = (publicId: string) =>
    run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, unit_factor,
         created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)`,
      publicId,
      product,
      publicId,
      tax,
      NOW,
      NOW,
    )
  const pen = variant("var_pen")
  const ink = variant("var_ink")
  const list = run(
    `INSERT INTO price_lists (public_id, name, channel_id, currency, type, priority, includes_tax,
       status, created_at, updated_at) VALUES ('pl_st', 'base', ?, 'USD', 'base', 0, 0, 'active', ?, ?)`,
    channel.id,
    NOW,
    NOW,
  )
  run(
    `INSERT INTO prices (price_list_id, variant_id, amount, currency, created_at, updated_at)
     VALUES (?, ?, 500, 'USD', ?, ?)`,
    list,
    ink,
    NOW,
    NOW,
  )
  const location = run(
    "INSERT INTO stock_locations (public_id, name, created_at, updated_at) VALUES ('loc_st', 'A', ?, ?)",
    NOW,
    NOW,
  )
  run(
    `INSERT INTO channel_stock_locations (channel_id, location_id, priority, created_at, updated_at)
     VALUES (?, ?, 0, ?, ?)`,
    channel.id,
    location,
    NOW,
    NOW,
  )
  for (const [v, reserved] of [
    [pen, 2],
    [ink, 0],
  ] as const) {
    run(
      `INSERT INTO stock_levels (variant_id, location_id, on_hand, reserved, created_at, updated_at)
       VALUES (?, ?, 10, ?, ?, ?)`,
      v,
      location,
      reserved,
      NOW,
      NOW,
    )
  }
  const payment = run(
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES ('pm_st', 'pm_st', 0, 'manual', ?, ?)`,
    NOW,
    NOW,
  )
  const customer = run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES ('cus_st', 's@example.com', 's@example.com', 'checkout', ?, ?)`,
    NOW,
    NOW,
  )
  const allocation = JSON.stringify({
    allocation: [{ variantId: pen, locationId: location, quantity: 2 }],
  })
  const reservation = run(
    `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
       payment_method_id, status, expires_at, created_at, updated_at)
     VALUES ('rsv_st', 0, ?, ?, ?, 'settled', ?, ?, ?)`,
    channel.id,
    allocation,
    payment,
    NOW,
    NOW,
    NOW,
  )
  run(
    `INSERT INTO stock_movements (variant_id, location_id, kind, quantity, units, ref_type, ref_id,
       created_at) VALUES (?, ?, 'reservation', 2, 2, 'reservation', ?, ?)`,
    pen,
    location,
    reservation,
    NOW,
  )
  const order = run(
    `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
       subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status,
       lang, state, placed_at, updated_at)
     VALUES ('ord_st', '2026-1', ?, ?, ?, 'USD', 2000, 0, 2000, 0, 0, 'awaiting', 'en', 'placed',
       ?, ?)`,
    channel.id,
    customer,
    reservation,
    NOW,
    NOW,
  )
  run(
    `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
       unit_price_gross, base_unit_price, quantity, stock_units, location_id)
     VALUES ('itm_st', ?, ?, 'Pen', 'var_pen', 1000, 1000, 1000, 2, 2, ?)`,
    order,
    pen,
    location,
  )

  const ctx: OrderAdminCtx = {
    platform,
    now: NOW + 1,
    actor: { type: "admin", id: 1, permissions: new Set(["orders:write"]) },
    requestId: "req_st",
    channelId: channel.id,
  }
  const amend = (edits: AmendmentEdit[], requestId = "req_st") =>
    applyAmendment(
      { ...ctx, requestId },
      {
        orderPublicId: "ord_st",
        expectedVersion: Number(one("SELECT updated_at FROM orders")),
        edits,
      },
    )
  const reserved = (v: number) => one("SELECT reserved FROM stock_levels WHERE variant_id = ?", v)
  return { ctx, run, one, amend, reserved, pen, ink, order, payment }
}
