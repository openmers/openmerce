import type { H } from "../../products/__testing__/harness"
import { NOW } from "../../products/__testing__/harness"

/** Warehouse linked to a channel; low-stock reads only count the link's levels. */
export function addStockLocation(h: H, publicId: string, channelId: number): number {
  const locationId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO stock_locations (public_id, name, active, pickup_enabled, created_at, updated_at)
         VALUES (?, ?, 1, 0, ?, ?)`,
      )
      .run(publicId, publicId, NOW, NOW).lastInsertRowid,
  )
  h.sqlite.write
    .prepare(
      `INSERT INTO channel_stock_locations (channel_id, location_id, priority, created_at, updated_at)
       VALUES (?, ?, 0, ?, ?)`,
    )
    .run(channelId, locationId, NOW, NOW)
  return locationId
}

export function addStockLevel(
  h: H,
  variantId: number,
  locationId: number,
  onHand: number,
  reserved = 0,
  safety = 0,
) {
  h.sqlite.write
    .prepare(
      `INSERT INTO stock_levels (variant_id, location_id, on_hand, reserved, safety, version,
         created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(variantId, locationId, onHand, reserved, safety, NOW, NOW)
}

export function addCustomer(
  h: H,
  publicId: string,
  email: string,
  firstName: string | null = null,
  lastName: string | null = null,
): number {
  return Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO customers (public_id, email, email_normalized, first_name, last_name, source,
           created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'checkout', ?, ?)`,
      )
      .run(publicId, email, email, firstName, lastName, NOW, NOW).lastInsertRowid,
  )
}

/** One paid (or otherwise statused) order with an own reservation, for direct-orders reports. */
export function addReportOrder(
  h: H,
  row: {
    publicId: string
    channelId: number
    customerId: number
    currency?: string
    totalGross: number
    paymentStatus?: string
    state?: string
    placedAt?: number
  },
) {
  const methodId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
         VALUES (?, 'Fake', 0, 'fake', ?, ?)`,
      )
      .run(`fake_${row.publicId}`, NOW, NOW).lastInsertRowid,
  )
  const reservationId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
           payment_method_id, status, expires_at, created_at, updated_at)
         VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
      )
      .run(`rsv_${row.publicId}`, row.channelId, methodId, NOW, NOW, NOW).lastInsertRowid,
  )
  h.sqlite.write
    .prepare(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, state,
         payment_status, lang, placed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, ?, ?, 'en', ?, ?)`,
    )
    .run(
      row.publicId,
      row.publicId,
      row.channelId,
      row.customerId,
      reservationId,
      row.currency ?? "USD",
      row.totalGross,
      row.totalGross,
      row.state ?? "placed",
      row.paymentStatus ?? "paid",
      row.placedAt ?? NOW,
      NOW,
    )
}
