import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel, loadChannels } from "../../channels"
import type { OrderAdminCtx } from "../transitions/transitionOrder"
import { applyAmendment } from "./applyAmendment"

const NOW = 1_700_000_000_000

type Seed = { ctx: OrderAdminCtx; conn: Database.Database; order: () => number }

async function setup(getDb: () => Database.Database): Promise<Seed> {
  const conn = getDb()
  const platform = sqlitePlatform(conn)
  await createDefaultChannel(
    platform,
    { publicId: "chn_amend", code: "main", domain: "shop.test" },
    NOW,
  )
  const channel = (await loadChannels(platform))[0]
  if (!channel) throw new Error("channel missing")

  let n = 0
  const run = (text: string, ...args: unknown[]) =>
    Number(conn.prepare(text).run(...args).lastInsertRowid)

  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_amend', ?, ?)",
    NOW,
    NOW,
  )
  const variant = run(
    `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, unit_factor,
       created_at, updated_at) VALUES ('var_amend', ?, 'SKU-1', ?, 1, ?, ?)`,
    product,
    tax,
    NOW,
    NOW,
  )
  const payment = run(
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES ('pm_amend', 'pm_amend', 0, 'manual', ?, ?)`,
    NOW,
    NOW,
  )
  const customer = run(
    `INSERT INTO customers (public_id, email, email_normalized, source, created_at, updated_at)
     VALUES ('cus_amend', 'amend@example.com', 'amend@example.com', 'checkout', ?, ?)`,
    NOW,
    NOW,
  )

  const order = () => {
    n += 1
    const reservation = run(
      `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
         payment_method_id, status, expires_at, created_at, updated_at)
       VALUES (?, 0, ?, '{}', ?, 'settled', ?, ?, ?)`,
      `rsv_amend_${n}`,
      channel.id,
      payment,
      NOW,
      NOW,
      NOW,
    )
    const orderId = run(
      `INSERT INTO orders (public_id, number, channel_id, customer_id, reservation_id, currency,
         subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status,
         lang, state, placed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'USD', 2000, 0, 2000, 0, 0, 'awaiting', 'en', 'placed', ?, ?)`,
      `ord_amend_${n}`,
      `2026-${n}`,
      channel.id,
      customer,
      reservation,
      NOW,
      NOW,
    )
    run(
      `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
         unit_price_gross, base_unit_price, quantity, stock_units)
       VALUES (?, ?, ?, 'Pen', 'SKU-1', 1000, 1000, 1000, 2, 2)`,
      `itm_amend_${n}`,
      orderId,
      variant,
    )
    return orderId
  }

  const ctx: OrderAdminCtx = {
    platform,
    now: NOW + 1,
    actor: { type: "admin", id: 1, permissions: new Set(["orders:write"]) },
    requestId: "req_amend",
    channelId: channel.id,
  }
  return { ctx, conn, order }
}

describeOnTargets("applyAmendment", (getDb) => {
  it("writes lines, totals, audit and event in one guarded call", async () => {
    const { ctx, conn, order } = await setup(getDb)
    order()
    const result = await applyAmendment(ctx, {
      orderPublicId: "ord_amend_1",
      expectedVersion: NOW,
      edits: [{ kind: "quantity", lineId: "itm_amend_1", quantity: 5 }],
    })

    expect(result.applied).toBe(true)
    expect(result.version).toBe(NOW + 1)
    expect(result.preview.totals).toEqual({
      before: { net: 2000, tax: 0, gross: 2000 },
      after: { net: 5000, tax: 0, gross: 5000 },
    })
    const line = conn
      .prepare("SELECT quantity, stock_units FROM order_lines WHERE public_id = 'itm_amend_1'")
      .get() as { quantity: number; stock_units: number }
    expect(line).toEqual({ quantity: 5, stock_units: 5 })
    expect(
      conn
        .prepare("SELECT subtotal_net, total_gross FROM orders WHERE public_id = 'ord_amend_1'")
        .get(),
    ).toEqual({ subtotal_net: 5000, total_gross: 5000 })
    expect(
      conn.prepare("SELECT count(*) FROM audit_log WHERE action = 'orders:amend'").pluck().get(),
    ).toBe(1)
    expect(
      conn.prepare("SELECT count(*) FROM order_events WHERE kind = 'amended'").pluck().get(),
    ).toBe(1)
  })

  it("is idempotent for the same request and refuses a stale version", async () => {
    const { ctx, conn, order } = await setup(getDb)
    order()
    const input = {
      orderPublicId: "ord_amend_1",
      expectedVersion: NOW,
      edits: [{ kind: "quantity" as const, lineId: "itm_amend_1", quantity: 5 }],
    }
    expect((await applyAmendment(ctx, input)).applied).toBe(true)

    const replay = await applyAmendment(ctx, input)
    expect(replay.applied).toBe(false)
    expect(replay.version).toBe(NOW + 1)
    expect(
      conn.prepare("SELECT count(*) FROM audit_log WHERE action = 'orders:amend'").pluck().get(),
    ).toBe(1)

    await expect(
      applyAmendment(
        { ...ctx, requestId: "req_amend_2" },
        { ...input, edits: [{ kind: "quantity", lineId: "itm_amend_1", quantity: 6 }] },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })

  it("refuses a non-placed order and a total below the captured payment", async () => {
    const { ctx, conn, order } = await setup(getDb)
    order()

    conn.prepare("UPDATE orders SET state = 'cancelled', updated_at = ?").run(NOW + 2)
    await expect(
      applyAmendment(
        { ...ctx, requestId: "req_amend_cancelled" },
        {
          orderPublicId: "ord_amend_1",
          expectedVersion: NOW + 2,
          edits: [{ kind: "quantity", lineId: "itm_amend_1", quantity: 5 }],
        },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" })

    conn.prepare("UPDATE orders SET state = 'placed', updated_at = ?").run(NOW + 3)
    const orderId = conn
      .prepare("SELECT id FROM orders WHERE public_id = 'ord_amend_1'")
      .pluck()
      .get() as number
    conn
      .prepare(
        `INSERT INTO payments (public_id, order_id, payment_method_id, amount, currency, state,
           refunded_amount, external_refunded_amount, created_at, updated_at)
         VALUES ('pay_amend', ?, 1, 2000, 'USD', 'settled', 0, 0, ?, ?)`,
      )
      .run(orderId, NOW, NOW)
    await expect(
      applyAmendment(
        { ...ctx, requestId: "req_amend_paid" },
        {
          orderPublicId: "ord_amend_1",
          expectedVersion: NOW + 3,
          edits: [{ kind: "quantity", lineId: "itm_amend_1", quantity: 1 }],
        },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })
})
