import type { H } from "../../products/__testing__/harness"
import { NOW } from "../../products/__testing__/harness"

export type OverviewBody = {
  from: string
  to: string
  currencies: {
    currency: string
    current: Record<string, number>
    previous: Record<string, number>
    days: { day: string; orderCount: number; gross: number; refundedAmount: number }[]
  }[]
}

export type TopBody = {
  currencies: {
    currency: string
    items: {
      variantPublicId: string | null
      productName: string
      variantName: string
      sku: string | null
      quantity: number
      netAmount: number
      refundedQuantity: number
    }[]
  }[]
}

export function mainChannel(h: H): number {
  return (
    h.sqlite.write.prepare("SELECT id FROM channels WHERE public_id = 'chn_main'").get() as {
      id: number
    }
  ).id
}

export function addChannel(h: H, publicId: string, code: string): number {
  const info = h.sqlite.write
    .prepare(
      `INSERT INTO channels (public_id, code, default_currency, currencies, default_lang, langs,
         is_default, timezone, settings, settings_version, created_at, updated_at)
       VALUES (?, ?, 'USD', '["USD","EUR"]', 'en', '["en"]', 0, 'UTC', '{}', 0, ?, ?)`,
    )
    .run(publicId, code, NOW, NOW)
  return Number(info.lastInsertRowid)
}

export function addSales(
  h: H,
  row: {
    day: string
    channelId: number
    currency: string
    orderCount?: number
    gross?: number
    net?: number
    refundedAmount?: number
  },
) {
  h.sqlite.write
    .prepare(
      `INSERT INTO stats_daily_sales (day, channel_id, currency, order_count, gross, discount, net,
         tax, shipping, refunded_amount, refund_count) VALUES (?, ?, ?, ?, ?, 0, ?, 0, 0, ?, 0)`,
    )
    .run(
      row.day,
      row.channelId,
      row.currency,
      row.orderCount ?? 0,
      row.gross ?? 0,
      row.net ?? 0,
      row.refundedAmount ?? 0,
    )
}

/** Product + variant with one translated option value so the variant name is not empty. */
export function addVariant(h: H, publicId: string, productPublicId: string, sku: string): number {
  const tax = h.sqlite.write
    .prepare(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES (?, 'Tax', ?, ?)",
    )
    .run(publicId, NOW, NOW).lastInsertRowid
  const productId = Number(
    h.sqlite.write
      .prepare("INSERT INTO products (public_id, created_at, updated_at) VALUES (?, ?, ?)")
      .run(productPublicId, NOW, NOW).lastInsertRowid,
  )
  h.sqlite.write
    .prepare(
      `INSERT INTO product_translations (product_id, lang, name, slug, created_at, updated_at)
       VALUES (?, 'en', ?, ?, ?, ?)`,
    )
    .run(productId, `Product ${productPublicId}`, productPublicId, NOW, NOW)
  const optionId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO product_options (product_id, code, position, created_at, updated_at)
         VALUES (?, 'size', 0, ?, ?)`,
      )
      .run(productId, NOW, NOW).lastInsertRowid,
  )
  const valueId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO option_values (option_id, code, position, created_at, updated_at)
         VALUES (?, 'm', 0, ?, ?)`,
      )
      .run(optionId, NOW, NOW).lastInsertRowid,
  )
  h.sqlite.write
    .prepare(
      `INSERT INTO option_value_translations (option_value_id, lang, name, created_at, updated_at)
       VALUES (?, 'en', 'Medium', ?, ?)`,
    )
    .run(valueId, NOW, NOW)
  const variantId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at,
           updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(publicId, productId, sku, Number(tax), NOW, NOW).lastInsertRowid,
  )
  h.sqlite.write
    .prepare(
      `INSERT INTO variant_option_values (variant_id, option_id, option_value_id, created_at)
       VALUES (?, ?, ?, ?)`,
    )
    .run(variantId, optionId, valueId, NOW)
  return variantId
}

/** Minimal order so `startReportRebuild` has a first day to schedule from. */
export function addOrder(h: H, channelId: number) {
  const methodId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
         VALUES (?, 'Fake', 0, 'fake', ?, ?)`,
      )
      .run(`fake_${channelId}`, NOW, NOW).lastInsertRowid,
  )
  const customerId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
         VALUES (?, ?, ?, 'checkout', ?, ?)`,
      )
      .run(`cus_${channelId}`, `a${channelId}@example.com`, `a${channelId}@example.com`, NOW, NOW)
      .lastInsertRowid,
  )
  const reservationId = Number(
    h.sqlite.write
      .prepare(
        `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
           payment_method_id, status, expires_at, created_at, updated_at)
         VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
      )
      .run(`rsv_${channelId}`, channelId, methodId, NOW, NOW, NOW).lastInsertRowid,
  )
  h.sqlite.write
    .prepare(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, state,
         payment_status, lang, placed_at, updated_at)
       VALUES (?, 'ORD-1', ?, ?, ?, 'USD', 1000, 200, 1200, 0, 0, 'placed', 'paid', 'en', ?, ?)`,
    )
    .run(`ord_${channelId}`, channelId, customerId, reservationId, NOW, NOW)
}

export async function body<T>(res: Response): Promise<T> {
  const parsed = (await res.json()) as { json?: T }
  return (parsed.json ?? parsed) as T
}
