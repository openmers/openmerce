import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { listAbandonedCarts } from "./abandoned"

const NOW = 1_700_000_000_000
const HOUR = 3_600_000

function fixtures(db: Database.Database) {
  let n = 0
  const run = (sql: string, ...args: unknown[]) =>
    Number(db.prepare(sql).run(...args).lastInsertRowid)
  const channel = run(
    `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
     VALUES ('chn_1', 'web', 'USD', '["USD"]', '["en"]', ?, ?)`,
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const variant = (sku: string) =>
    run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      `var_${sku}`,
      product,
      sku,
      tax,
      NOW,
      NOW,
    )
  const [v1, v2] = [variant("A"), variant("B")]
  const customer = run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES ('cus_1', 'owner@example.com', 'owner@example.com', 'register', ?, ?)`,
    NOW,
    NOW,
  )
  const cart = (
    opts: {
      idleHours?: number
      lines?: number[]
      email?: string | null
      customerId?: number | null
      status?: string
      remindedAt?: number | null
    } = {},
  ) => {
    const id = run(
      `INSERT INTO carts (public_id, channel_id, customer_id, status, currency, email, reminded_at,
         expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, 'USD', ?, ?, ?, ?, ?)`,
      `cart_${++n}`,
      channel,
      opts.customerId ?? null,
      opts.status ?? "active",
      opts.email ?? null,
      opts.remindedAt ?? null,
      NOW + 30 * 24 * HOUR,
      NOW,
      NOW - (opts.idleHours ?? 25) * HOUR,
    )
    for (const [i, quantity] of (opts.lines ?? [2]).entries()) {
      run(
        `INSERT INTO cart_lines (cart_id, variant_id, quantity, line_key, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?)`,
        id,
        i === 0 ? v1 : v2,
        quantity,
        NOW,
        NOW,
      )
    }
    return `cart_${n}`
  }
  return { channel, customer, cart, run }
}

describeOnTargets("listAbandonedCarts", (getDb) => {
  it("lists idle, non-empty, unreserved active carts, newest first, with e-mail and item count", async () => {
    const db = getDb()
    const f = fixtures(db)
    const p = sqlitePlatform(db)
    const owned = f.cart({ idleHours: 30, lines: [2, 3], customerId: f.customer, remindedAt: NOW })
    const guest = f.cart({ idleHours: 26, email: "guest@example.com" })
    f.cart({ idleHours: 2 }) // not idle long enough (default delay 24h)
    f.cart({ lines: [] })
    f.cart({ status: "closed" })
    f.run(
      `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
       VALUES ('pm', 'pm', 0, 'manual', ?, ?)`,
      NOW,
      NOW,
    )
    f.run(
      `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
         status, expires_at, created_at, updated_at)
       SELECT 'res_1', id, ?, '{}', (SELECT id FROM payment_methods LIMIT 1), 'active', ?, ?, ?
       FROM carts WHERE public_id = ?`,
      f.channel,
      NOW + HOUR,
      NOW,
      NOW,
      f.cart(),
    )

    const page = await listAbandonedCarts(p, { channelId: f.channel, now: NOW })
    expect(page).toEqual({
      items: [
        {
          cartId: guest,
          customer: null,
          email: "guest@example.com",
          itemCount: 2,
          currency: "USD",
          updatedAt: NOW - 26 * HOUR,
          reminderSentAt: null,
        },
        {
          cartId: owned,
          customer: { id: f.customer, publicId: expect.any(String) },
          email: "owner@example.com",
          itemCount: 5,
          currency: "USD",
          updatedAt: NOW - 30 * HOUR,
          reminderSentAt: NOW,
        },
      ],
      nextCursor: null,
    })
  })

  it("uses the channel's reminder delay and pages with an updatedAt:id cursor", async () => {
    const db = getDb()
    const f = fixtures(db)
    const p = sqlitePlatform(db)
    f.run(
      `INSERT INTO settings (scope, scope_id, key, value, created_at, updated_at)
       VALUES ('channel', ?, 'cart.abandonedReminder.delayHours', '1', ?, ?)`,
      f.channel,
      NOW,
      NOW,
    )
    const a = f.cart({ idleHours: 2 })
    const b = f.cart({ idleHours: 2 })
    const first = await listAbandonedCarts(p, { channelId: f.channel, now: NOW, limit: 1 })
    expect(first.items.map((row) => row.cartId)).toEqual([b])
    const second = await listAbandonedCarts(p, {
      channelId: f.channel,
      now: NOW,
      limit: 1,
      cursor: first.nextCursor ?? "",
    })
    expect(second.items.map((row) => row.cartId)).toEqual([a])
    expect(second.nextCursor).toBeNull()
    await expect(
      listAbandonedCarts(p, { channelId: f.channel, now: NOW, cursor: "bad" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })
})
