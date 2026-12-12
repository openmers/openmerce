import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, NOW, setupAndLogin } from "../products/__testing__/harness"

const HOUR = 3_600_000

describe("admin abandoned carts", () => {
  it("lists idle carts with a priced gross total and requires sign-in", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    h.setup()
    const db = h.sqlite.write
    const run = (sql: string, ...args: unknown[]) =>
      Number(db.prepare(sql).run(...args).lastInsertRowid)
    const channel = db.prepare("SELECT id, default_currency FROM channels").get() as {
      id: number
      default_currency: string
    }
    const tax = db.prepare("SELECT id FROM tax_categories").pluck().get() as number
    const product = run(
      "INSERT INTO products (public_id, status, created_at, updated_at) VALUES ('prod_1', 'active', ?, ?)",
      NOW,
      NOW,
    )
    const variant = run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES ('var_1', ?, 'MUG-1', ?, ?, ?)`,
      product,
      tax,
      NOW,
      NOW,
    )
    const list = run(
      `INSERT INTO price_lists (public_id, name, channel_id, currency, type, priority, includes_tax,
         created_at, updated_at) VALUES ('pl_1', 'Base', ?, ?, 'base', 0, 1, ?, ?)`,
      channel.id,
      channel.default_currency,
      NOW,
      NOW,
    )
    run(
      `INSERT INTO prices (price_list_id, variant_id, min_qty, amount, currency, created_at, updated_at)
       VALUES (?, ?, 1, 1500, ?, ?, ?)`,
      list,
      variant,
      channel.default_currency,
      NOW,
      NOW,
    )
    run("UPDATE channels SET default_price_list_id = ?", list)
    const cart = run(
      `INSERT INTO carts (public_id, channel_id, currency, email, expires_at, created_at, updated_at)
       VALUES ('cart_1', ?, ?, 'guest@example.com', ?, ?, ?)`,
      channel.id,
      channel.default_currency,
      NOW + 24 * HOUR,
      NOW,
      NOW - 25 * HOUR,
    )
    run(
      `INSERT INTO cart_lines (cart_id, variant_id, quantity, line_key, created_at, updated_at)
       VALUES (?, ?, 2, '', ?, ?)`,
      cart,
      variant,
      NOW,
      NOW,
    )

    const carts = rpcTestClient(h.app, HOST, cookie).admin.carts
    const res = await carts.abandonedList.$post({ json: { limit: 20 } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      items: [
        {
          cartId: "cart_1",
          email: "guest@example.com",
          itemCount: 2,
          total: 3000,
          currency: channel.default_currency,
          updatedAt: NOW - 25 * HOUR,
          reminderSentAt: null,
        },
      ],
      nextCursor: null,
    })
    expect(
      (await rpcTestClient(h.app, HOST).admin.carts.abandonedList.$post({ json: { limit: 20 } }))
        .status,
    ).toBe(401)
  })

  it("prices an owned cart with the owner's commerce groups (group tax rate)", async () => {
    const h = await harness()
    h.setup()
    const db = h.sqlite.write
    const run = (sql: string, ...args: unknown[]) =>
      Number(db.prepare(sql).run(...args).lastInsertRowid)
    const channel = db.prepare("SELECT id, default_currency FROM channels").get() as {
      id: number
      default_currency: string
    }
    const tax = db.prepare("SELECT id FROM tax_categories").pluck().get() as number
    const zone = run(
      "INSERT INTO zones (public_id, name, created_at, updated_at) VALUES ('zn_1', 'Home', ?, ?)",
      NOW,
      NOW,
    )
    const group = run(
      `INSERT INTO customer_groups (public_id, name, kind, affects_commerce, created_at, updated_at)
       VALUES ('cgr_exempt', 'Exempt', 'manual', 1, ?, ?)`,
      NOW,
      NOW,
    )
    const rate = (publicId: string, groupId: number | null, bp: number) =>
      run(
        `INSERT INTO tax_rates (public_id, zone_id, tax_category_id, customer_group_id, rate_bp,
           created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        publicId,
        zone,
        tax,
        groupId,
        bp,
        NOW,
        NOW,
      )
    rate("txr_std", null, 2000)
    rate("txr_exempt", group, 0)
    // before the first request: the test channel registry loads once and never reloads
    run("UPDATE channels SET default_tax_zone_id = ?, prices_include_tax = 0", zone)
    const product = run(
      "INSERT INTO products (public_id, status, created_at, updated_at) VALUES ('prod_1', 'active', ?, ?)",
      NOW,
      NOW,
    )
    const variant = run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES ('var_1', ?, 'MUG-1', ?, ?, ?)`,
      product,
      tax,
      NOW,
      NOW,
    )
    const list = run(
      `INSERT INTO price_lists (public_id, name, channel_id, currency, type, priority, includes_tax,
         created_at, updated_at) VALUES ('pl_1', 'Base', ?, ?, 'base', 0, 0, ?, ?)`,
      channel.id,
      channel.default_currency,
      NOW,
      NOW,
    )
    run(
      `INSERT INTO prices (price_list_id, variant_id, min_qty, amount, currency, created_at, updated_at)
       VALUES (?, ?, 1, 1000, ?, ?, ?)`,
      list,
      variant,
      channel.default_currency,
      NOW,
      NOW,
    )
    run("UPDATE channels SET default_price_list_id = ?", list)
    const customer = (publicId: string, email: string) =>
      run(
        `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
         VALUES (?, ?, ?, 'checkout', ?, ?)`,
        publicId,
        email,
        email,
        NOW,
        NOW,
      )
    const exempt = customer("cus_exempt", "exempt@example.com")
    const regular = customer("cus_regular", "regular@example.com")
    run(
      "INSERT INTO customer_group_members (group_id, customer_id, source, added_at) VALUES (?, ?, 'manual', ?)",
      group,
      exempt,
      NOW,
    )
    const cart = (publicId: string, customerId: number, idleHours: number) => {
      const id = run(
        `INSERT INTO carts (public_id, channel_id, customer_id, currency, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        publicId,
        channel.id,
        customerId,
        channel.default_currency,
        NOW + 24 * HOUR,
        NOW,
        NOW - idleHours * HOUR,
      )
      run(
        `INSERT INTO cart_lines (cart_id, variant_id, quantity, line_key, created_at, updated_at)
         VALUES (?, ?, 1, '', ?, ?)`,
        id,
        variant,
        NOW,
        NOW,
      )
    }
    cart("cart_exempt", exempt, 25)
    cart("cart_regular", regular, 26)

    const cookie = await setupAndLogin(h)
    const res = await rpcTestClient(h.app, HOST, cookie).admin.carts.abandonedList.$post({
      json: { limit: 20 },
    })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({
      items: [
        { cartId: "cart_exempt", total: 1000 },
        { cartId: "cart_regular", total: 1200 },
      ],
    })
    // the owner's internal id is used for pricing only, never returned
    expect(JSON.stringify(body)).not.toContain('"customer"')
  })
})
