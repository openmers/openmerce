import type Database from "better-sqlite3"
import { NOW, type seed } from "./fixtures"

type OrderArgs = {
  publicId: string
  number: string
  currency: string
  subtotalNet: number
  taxTotal: number
  totalGross: number
  shippingTotal: number
  state?: string
}

function insertReservation(db: Database.Database, channel: number, method: number, id: string) {
  return Number(
    db
      .prepare(
        `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
           payment_method_id, status, expires_at, created_at, updated_at)
         VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
      )
      .run(id, channel, method, NOW, NOW, NOW).lastInsertRowid,
  )
}

export function insertOrder(
  db: Database.Database,
  s: ReturnType<typeof seed>,
  args: OrderArgs,
): number {
  const reservation = insertReservation(db, s.channel, s.method, `rsv_${args.publicId}`)
  return Number(
    db
      .prepare(
        `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
           subtotal_net, tax_total, total_gross, discount_total, shipping_total, state,
           payment_status, lang, placed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'paid', 'en', ?, ?)`,
      )
      .run(
        args.publicId,
        args.number,
        s.channel,
        s.customer,
        reservation,
        args.currency,
        args.subtotalNet,
        args.taxTotal,
        args.totalGross,
        args.shippingTotal,
        args.state ?? "placed",
        NOW,
        NOW,
      ).lastInsertRowid,
  )
}

export function insertLine(
  db: Database.Database,
  order: number,
  variant: number,
  publicId: string,
  unitNet: number,
  unitGross: number,
  quantity = 1,
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
           unit_price_gross, base_unit_price, surcharge, quantity, stock_units)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        publicId,
        order,
        variant,
        "Item",
        "SKU",
        unitNet,
        unitGross,
        unitGross,
        quantity,
        quantity,
      ).lastInsertRowid,
  )
}

export function insertTaxLine(
  db: Database.Database,
  order: number,
  orderLine: number | null,
  rateBp: number,
  amount: number,
) {
  db.prepare(
    `INSERT INTO order_tax_lines (order_id, order_line_id, rate_bp, amount, tax_category)
     VALUES (?, ?, ?, ?, 'std')`,
  ).run(order, orderLine, rateBp, amount)
}

export function insertRefund(
  db: Database.Database,
  s: ReturnType<typeof seed>,
  order: number,
  currency: string,
  amount: number,
  lines: unknown[],
) {
  const payment = Number(
    db
      .prepare(
        `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
           created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'settled', ?, ?)`,
      )
      .run(`pay_${order}`, order, s.method, amount, currency, NOW, NOW).lastInsertRowid,
  )
  db.prepare(
    `INSERT INTO refunds (public_id, payment_id, order_id, amount, currency, state, lines, source,
       created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'settled', ?, 'admin', ?, ?)`,
  ).run(`ref_${order}`, payment, order, amount, currency, JSON.stringify(lines), NOW, NOW)
}
