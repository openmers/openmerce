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
})
