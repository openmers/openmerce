import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import type { OutboxJob } from "../../../jobs/types"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { cartReminderHandler } from "../../notify/handlers/cartReminder"
import { remindAbandonedCarts } from "./remindAbandonedCarts"

const NOW = 1_700_000_000_000
const HOUR = 3_600_000

/** One channel, one product and a signed-in customer with marketing consent and an idle cart. */
function fixtures(db: Database.Database) {
  let n = 0
  const run = (sql: string, ...args: unknown[]) =>
    Number(db.prepare(sql).run(...args).lastInsertRowid)
  const channel = run(
    `INSERT INTO channels (public_id, code, default_currency, currencies, default_lang, langs,
       created_at, updated_at) VALUES ('chn_1', 'web', 'USD', '["USD"]', 'en', '["en"]', ?, ?)`,
    NOW,
    NOW,
  )
  run(
    `INSERT INTO channel_domains (channel_id, domain, is_primary, created_at, updated_at)
     VALUES (?, 'shop.example.com', 1, ?, ?)`,
    channel,
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  run(
    `INSERT INTO product_translations (product_id, lang, name, slug, created_at, updated_at)
     VALUES (?, 'en', '<b>Mug</b>', 'mug', ?, ?)`,
    product,
    NOW,
    NOW,
  )
  const category = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const variant = run(
    `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
     VALUES ('var_1', ?, 'MUG-1', ?, ?, ?)`,
    product,
    category,
    NOW,
    NOW,
  )
  const customer = (opts: { account?: boolean; consent?: boolean; email?: string } = {}) => {
    const i = ++n
    const email = opts.email ?? `c${i}@example.com`
    const user =
      opts.account === false
        ? null
        : run(
            "INSERT INTO users (name, email, created_at, updated_at) VALUES ('U', ?, ?, ?)",
            `u${i}@example.com`,
            NOW,
            NOW,
          )
    const id = run(
      `INSERT INTO customers (public_id, email, email_normalized, first_name, user_id, source,
         created_at, updated_at) VALUES (?, ?, ?, 'Ada', ?, 'register', ?, ?)`,
      `cus_${i}`,
      email,
      `${email}#${i}`,
      user,
      NOW,
      NOW,
    )
    if (opts.consent !== false) {
      run(
        `INSERT INTO customer_consent_state (customer_id, channel, purpose, status, updated_at)
         VALUES (?, 'email', 'marketing', 'granted', ?)`,
        id,
        NOW,
      )
    }
    return id
  }
  const cart = (customerId: number | null, opts: { idleHours?: number; lines?: number } = {}) => {
    const id = run(
      `INSERT INTO carts (public_id, channel_id, customer_id, currency, expires_at, created_at,
         updated_at) VALUES (?, ?, ?, 'USD', ?, ?, ?)`,
      `cart_${++n}`,
      channel,
      customerId,
      NOW + 30 * 24 * HOUR,
      NOW,
      NOW - (opts.idleHours ?? 25) * HOUR,
    )
    if ((opts.lines ?? 1) > 0) {
      run(
        `INSERT INTO cart_lines (cart_id, variant_id, quantity, line_key, created_at, updated_at)
         VALUES (?, ?, 2, '', ?, ?)`,
        id,
        variant,
        NOW,
        NOW,
      )
    }
    return id
  }
  const enable = (value: unknown = true, key = "cart.abandonedReminder.enabled") =>
    run(
      `INSERT INTO settings (scope, scope_id, key, value, created_at, updated_at)
       VALUES ('channel', ?, ?, ?, ?, ?)`,
      channel,
      key,
      JSON.stringify(value),
      NOW,
      NOW,
    )
  const one = (sql: string, ...args: unknown[]) =>
    db
      .prepare(sql)
      .pluck()
      .get(...args)
  const events = () => one("SELECT count(*) FROM outbox WHERE event = 'cart.reminder'") as number
  return { channel, customer, cart, enable, one, events, run }
}

function lastEvent(db: Database.Database): OutboxJob {
  const row = db
    .prepare("SELECT id, public_id, payload FROM outbox WHERE event = 'cart.reminder' LIMIT 1")
    .get() as { id: number; public_id: string; payload: string }
  return {
    id: row.id,
    publicId: row.public_id,
    kind: "event",
    topic: "cart.reminder",
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    appInstallationId: null,
    attempts: 0,
  }
}

describeOnTargets("remindAbandonedCarts", (getDb) => {
  it("enqueues one reminder per cart and never a second one", async () => {
    const db = getDb()
    const p = sqlitePlatform(db)
    const f = fixtures(db)
    f.enable()
    const c = f.cart(f.customer())

    expect(await remindAbandonedCarts(p, { now: NOW })).toBe(1)
    expect(f.one("SELECT reminded_at FROM carts WHERE id = ?", c)).toBe(NOW)
    expect(await remindAbandonedCarts(p, { now: NOW + 48 * HOUR })).toBe(0)
    expect(f.events()).toBe(1)
  })

  it("does nothing while the setting is off (the default)", async () => {
    const db = getDb()
    const f = fixtures(db)
    f.cart(f.customer())
    expect(await remindAbandonedCarts(sqlitePlatform(db), { now: NOW })).toBe(0)
    expect(f.events()).toBe(0)
  })

  it("skips carts that are not eligible", async () => {
    const db = getDb()
    const f = fixtures(db)
    f.enable()
    f.cart(f.customer({ account: false })) // guest checkout customer
    f.cart(f.customer({ consent: false }))
    f.cart(f.customer({ email: " " }))
    f.cart(f.customer(), { lines: 0 })
    f.cart(f.customer(), { idleHours: 2 })
    f.cart(null)
    const converted = f.cart(f.customer())
    f.run(
      `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
       VALUES ('manual', 'Manual', 0, 'manual', ?, ?)`,
      NOW,
      NOW,
    )
    f.run(
      `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
         payment_method_id, status, expires_at, created_at, updated_at)
       VALUES ('rsv_1', ?, ?, '{}', 1, 'settled', ?, ?, ?)`,
      converted,
      f.channel,
      NOW,
      NOW,
      NOW,
    )
    expect(await remindAbandonedCarts(sqlitePlatform(db), { now: NOW })).toBe(0)
    expect(f.events()).toBe(0)
  })

  it("honours the delay setting and the batch limit", async () => {
    const db = getDb()
    const p = sqlitePlatform(db)
    const f = fixtures(db)
    f.enable()
    f.enable(48, "cart.abandonedReminder.delayHours")
    f.cart(f.customer())
    expect(await remindAbandonedCarts(p, { now: NOW })).toBe(0)
    f.cart(f.customer(), { idleHours: 49 })
    f.cart(f.customer(), { idleHours: 50 })
    expect(await remindAbandonedCarts(p, { now: NOW, limit: 1 })).toBe(1)
    expect(await remindAbandonedCarts(p, { now: NOW })).toBe(1)
  })

  it("the handler writes one escaped e-mail with the cart link, idempotently", async () => {
    const db = getDb()
    const p = sqlitePlatform(db)
    const f = fixtures(db)
    f.enable()
    f.cart(f.customer())
    await remindAbandonedCarts(p, { now: NOW })
    const job = lastEvent(db)
    await cartReminderHandler(job, { platform: p, now: NOW })
    await cartReminderHandler(job, { platform: p, now: NOW })
    const payload = JSON.parse(
      f.one("SELECT payload FROM outbox WHERE kind = 'notify'") as string,
    ) as { type: string; lang: string; data: { lines: unknown[]; url: string } }
    expect(f.one("SELECT count(*) FROM outbox WHERE kind = 'notify'")).toBe(1)
    expect(payload.type).toBe("cart_reminder")
    expect(payload.lang).toBe("en")
    expect(payload.data.lines).toEqual([{ name: "<b>Mug</b>", quantity: 2 }])
    expect(payload.data.url).toBe("https://shop.example.com/cart")
  })

  it("the handler sends nothing once consent is withdrawn", async () => {
    const db = getDb()
    const p = sqlitePlatform(db)
    const f = fixtures(db)
    f.enable()
    f.cart(f.customer())
    await remindAbandonedCarts(p, { now: NOW })
    f.run("UPDATE customer_consent_state SET status = 'withdrawn'")
    await cartReminderHandler(lastEvent(db), { platform: p, now: NOW })
    expect(f.one("SELECT count(*) FROM outbox WHERE kind = 'notify'")).toBe(0)
  })
})
