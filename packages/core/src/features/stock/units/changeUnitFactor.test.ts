import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { createDefaultChannel, loadChannels } from "../../channels"
import { type StockCtx, StockError } from "../types"
import { changeUnitFactor } from "./changeUnitFactor"

const NOW = 1_700_000_000_000
type Allocation = { variantId: number; locationId: number; quantity: number }

type Seed = {
  variant: (opts?: { publicId?: string; unitFactor?: number }) => number
  reservation: (status: string, allocation: Allocation[]) => number
  order: (opts?: { state?: string }) => number
  orderLine: (orderId: number, variantId: number) => number
}

async function setup(getDb: () => Database.Database) {
  const conn = getDb()
  const platform = sqlitePlatform(conn)
  await createDefaultChannel(
    platform,
    { publicId: "chn_main", code: "main", domain: "shop.test" },
    NOW,
  )
  const channel = (await loadChannels(platform))[0]
  if (!channel) throw new Error("channel missing")
  const ctx: StockCtx = {
    platform,
    channel,
    lang: "en",
    actor: { type: "admin", id: 1, permissions: new Set(["stock:write"]) },
    now: NOW,
    requestId: "req_units",
  }

  let n = 0
  const run = (text: string, ...args: unknown[]) =>
    Number(conn.prepare(text).run(...args).lastInsertRowid)

  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  const payment = run(
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES ('pm', 'pm', 0, 'manual', ?, ?)`,
    NOW,
    NOW,
  )

  const seed: Seed = {
    variant: (opts = {}) =>
      run(
        `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, unit_factor,
           created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        opts.publicId ?? `var_${++n}`,
        product,
        `SKU-${n}`,
        tax,
        opts.unitFactor ?? 1,
        NOW,
        NOW,
      ),
    reservation: (status, allocation) =>
      run(
        `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot,
           payment_method_id, status, expires_at, created_at, updated_at)
         VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?)`,
        `rsv_${++n}`,
        channel.id,
        JSON.stringify({ allocation }),
        payment,
        status,
        NOW,
        NOW,
        NOW,
      ),
    order: (opts = {}) => {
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
           subtotal_net, tax_total, total_gross, discount_total, shipping_total, payment_status,
           lang, state, placed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'USD', 1000, 200, 1200, 0, 0, 'awaiting', 'en', ?, ?, ?)`,
        `ord_${++n}`,
        `2026-${n}`,
        channel.id,
        customer,
        seed.reservation("settled", []),
        opts.state ?? "placed",
        NOW,
        NOW,
      )
    },
    orderLine: (orderId, variantId) =>
      run(
        `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
           unit_price_gross, base_unit_price, quantity, stock_units)
         VALUES (?, ?, ?, 'Item', 'SKU', 500, 600, 500, 1, 1)`,
        `itm_${++n}`,
        orderId,
        variantId,
      ),
  }

  const factorOf = (variantId: number) =>
    conn
      .prepare("SELECT unit_factor, version FROM product_variants WHERE id = ?")
      .get(variantId) as { unit_factor: number; version: number }

  return { conn, ctx, seed, factorOf }
}

describeOnTargets("changeUnitFactor", (getDb) => {
  it("changes the factor when no reservation or order references the variant", async () => {
    const { ctx, seed, factorOf } = await setup(getDb)
    const variant = seed.variant({ unitFactor: 1 })

    await changeUnitFactor(ctx, { variantPublicId: "var_1", unitFactor: 12 })

    expect(factorOf(variant)).toEqual({ unit_factor: 12, version: 1 })
  })

  it("rejects with CONFLICT while an open reservation includes the variant", async () => {
    const { ctx, seed, factorOf } = await setup(getDb)
    const variant = seed.variant({ unitFactor: 1 })
    seed.reservation("active", [{ variantId: variant, locationId: 1, quantity: 2 }])

    const call = changeUnitFactor(ctx, { variantPublicId: "var_1", unitFactor: 12 })

    await expect(call).rejects.toMatchObject({ code: "CONFLICT" })
    await expect(call).rejects.toBeInstanceOf(StockError)
    expect(factorOf(variant).unit_factor).toBe(1)
  })

  it("ignores a released reservation", async () => {
    const { ctx, seed, factorOf } = await setup(getDb)
    const variant = seed.variant({ unitFactor: 1 })
    seed.reservation("released", [{ variantId: variant, locationId: 1, quantity: 2 }])

    await changeUnitFactor(ctx, { variantPublicId: "var_1", unitFactor: 12 })

    expect(factorOf(variant).unit_factor).toBe(12)
  })

  it("rejects with CONFLICT while a non-cancelled order line references the variant", async () => {
    const { ctx, seed, factorOf } = await setup(getDb)
    const variant = seed.variant({ unitFactor: 1 })
    seed.orderLine(seed.order(), variant)

    await expect(
      changeUnitFactor(ctx, { variantPublicId: "var_1", unitFactor: 12 }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    expect(factorOf(variant).unit_factor).toBe(1)
  })

  it("ignores a cancelled order", async () => {
    const { ctx, seed, factorOf } = await setup(getDb)
    const variant = seed.variant({ unitFactor: 1 })
    seed.orderLine(seed.order({ state: "cancelled" }), variant)

    await changeUnitFactor(ctx, { variantPublicId: "var_1", unitFactor: 12 })

    expect(factorOf(variant).unit_factor).toBe(12)
  })

  it("is a no-op when the factor is unchanged", async () => {
    const { ctx, seed, factorOf } = await setup(getDb)
    const variant = seed.variant({ unitFactor: 12 })
    seed.reservation("active", [{ variantId: variant, locationId: 1, quantity: 2 }])

    await changeUnitFactor(ctx, { variantPublicId: "var_1", unitFactor: 12 })

    expect(factorOf(variant)).toEqual({ unit_factor: 12, version: 0 })
  })

  it("rejects an invalid factor and an unknown variant", async () => {
    const { ctx } = await setup(getDb)

    await expect(
      changeUnitFactor(ctx, { variantPublicId: "var_1", unitFactor: 0 }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      changeUnitFactor(ctx, { variantPublicId: "missing", unitFactor: 2 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })
})
