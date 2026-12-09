import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { purgeExpiredCarts } from "./purgeExpiredCarts"

const NOW = 1_700_000_000_000

/** Raw fixture rows for the purge guards; mirrors the commerce schema tests. */
function fixtures(db: Database.Database) {
  let n = 0
  const run = (sql: string, ...args: unknown[]) =>
    Number(db.prepare(sql).run(...args).lastInsertRowid)
  const channel = () =>
    run(
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
       VALUES (?, ?, 'USD', '["USD"]', '["en"]', ?, ?)`,
      `chn_${++n}`,
      `c${n}`,
      NOW,
      NOW,
    )
  const cart = (channelId: number, expiresAt: number, status = "active") =>
    run(
      `INSERT INTO carts (public_id, channel_id, currency, status, expires_at, created_at, updated_at)
       VALUES (?, ?, 'USD', ?, ?, ?, ?)`,
      `cart_${++n}`,
      channelId,
      status,
      expiresAt,
      NOW,
      NOW,
    )
  const variant = () => {
    const product = run(
      "INSERT INTO products (public_id, created_at, updated_at) VALUES (?, ?, ?)",
      `prod_${++n}`,
      NOW,
      NOW,
    )
    const category = run(
      "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
      `cat_${++n}`,
      `cat_${n}`,
      NOW,
      NOW,
    )
    return run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      `var_${++n}`,
      product,
      `SKU-${n}`,
      category,
      NOW,
      NOW,
    )
  }
  const cartLine = (cartId: number, variantId: number) =>
    run(
      `INSERT INTO cart_lines (cart_id, variant_id, quantity, line_key, created_at, updated_at)
       VALUES (?, ?, 1, '', ?, ?)`,
      cartId,
      variantId,
      NOW,
      NOW,
    )
  const reservation = (cartId: number, channelId: number) => {
    const method = run(
      `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
       VALUES (?, ?, 0, 'manual', ?, ?)`,
      `pm_${++n}`,
      `pm_${n}`,
      NOW,
      NOW,
    )
    return run(
      `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
         payment_method_id, status, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, '{}', ?, 'active', ?, ?, ?)`,
      `rsv_${++n}`,
      cartId,
      channelId,
      method,
      NOW,
      NOW,
      NOW,
    )
  }
  const order = (reservationId: number, channelId: number) => {
    const customer = run(
      `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
       VALUES (?, ?, ?, 'checkout', ?, ?)`,
      `cus_${++n}`,
      `c${n}@example.com`,
      `c${n}@example.com`,
      NOW,
      NOW,
    )
    return run(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status, lang,
         placed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'USD', 1000, 200, 1200, 0, 0, 'awaiting', 'en', ?, ?)`,
      `ord_${++n}`,
      `2026-${n}`,
      channelId,
      customer,
      reservationId,
      NOW,
      NOW,
    )
  }
  const count = (table: string) =>
    db.prepare(`SELECT count(*) FROM "${table}"`).pluck().get() as number
  return { channel, cart, variant, cartLine, reservation, order, count }
}

describeOnTargets("purgeExpiredCarts", (getDb) => {
  it("deletes an expired active cart together with its lines", async () => {
    const db = getDb()
    const p = sqlitePlatform(db)
    const f = fixtures(db)
    const ch = f.channel()
    const c = f.cart(ch, NOW - 1)
    f.cartLine(c, f.variant())
    f.cartLine(c, f.variant())

    expect(await purgeExpiredCarts(p, { now: NOW })).toBe(1)
    expect(f.count("carts")).toBe(0)
    expect(f.count("cart_lines")).toBe(0)
  })

  it("keeps a cart that has not expired yet", async () => {
    const db = getDb()
    const f = fixtures(db)
    f.cart(f.channel(), NOW + 1)

    expect(await purgeExpiredCarts(sqlitePlatform(db), { now: NOW })).toBe(0)
    expect(f.count("carts")).toBe(1)
  })

  it("keeps a non-active cart even when expired", async () => {
    const db = getDb()
    const f = fixtures(db)
    f.cart(f.channel(), NOW - 1, "closed")

    expect(await purgeExpiredCarts(sqlitePlatform(db), { now: NOW })).toBe(0)
    expect(f.count("carts")).toBe(1)
  })

  it("keeps an expired cart referenced by a checkout reservation", async () => {
    const db = getDb()
    const f = fixtures(db)
    const ch = f.channel()
    const c = f.cart(ch, NOW - 1)
    f.reservation(c, ch)

    expect(await purgeExpiredCarts(sqlitePlatform(db), { now: NOW })).toBe(0)
    expect(f.count("carts")).toBe(1)
  })

  it("keeps an expired cart whose reservation became an order", async () => {
    const db = getDb()
    const f = fixtures(db)
    const ch = f.channel()
    const c = f.cart(ch, NOW - 1)
    f.order(f.reservation(c, ch), ch)

    expect(await purgeExpiredCarts(sqlitePlatform(db), { now: NOW })).toBe(0)
    expect(f.count("carts")).toBe(1)
  })

  it("respects the batch limit", async () => {
    const db = getDb()
    const f = fixtures(db)
    const ch = f.channel()
    for (let i = 0; i < 3; i++) f.cart(ch, NOW - 1)

    expect(await purgeExpiredCarts(sqlitePlatform(db), { now: NOW, limit: 2 })).toBe(2)
    expect(f.count("carts")).toBe(1)
  })
})
