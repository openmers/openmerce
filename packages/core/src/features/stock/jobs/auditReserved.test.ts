import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { type AuditReservedCursor, auditReserved } from "./auditReserved"

const NOW = 1_700_000_000_000
type Allocation = { variantId: number; locationId: number; quantity: number }[]

function seed(db: Database.Database) {
  let n = 0
  const run = (text: string, ...args: unknown[]) =>
    Number(db.prepare(text).run(...args).lastInsertRowid)
  const channel = run(
    `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
     VALUES ('chn_1', 'c1', 'USD', '["USD"]', '["en"]', ?, ?)`,
    NOW,
    NOW,
  )
  const tax = run(
    "INSERT INTO tax_categories (code, name, created_at, updated_at) VALUES ('std', 'std', ?, ?)",
    NOW,
    NOW,
  )
  const payment = run(
    `INSERT INTO payment_methods (code, name, position, handler_code, created_at, updated_at)
     VALUES ('pm', 'pm', 0, 'manual', ?, ?)`,
    NOW,
    NOW,
  )
  const product = run(
    "INSERT INTO products (public_id, created_at, updated_at) VALUES ('prod_1', ?, ?)",
    NOW,
    NOW,
  )
  const variant = () =>
    run(
      `INSERT INTO product_variants (public_id, product_id, sku, tax_category_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      `var_${++n}`,
      product,
      `SKU-${n}`,
      tax,
      NOW,
      NOW,
    )
  const location = () =>
    run(
      `INSERT INTO stock_locations (public_id, name, created_at, updated_at)
       VALUES (?, 'Depo', ?, ?)`,
      `loc_${++n}`,
      NOW,
      NOW,
    )
  const level = (variantId: number, locationId: number, onHand: number, reserved: number) =>
    run(
      `INSERT INTO stock_levels (variant_id, location_id, on_hand, reserved, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      variantId,
      locationId,
      onHand,
      reserved,
      NOW,
      NOW,
    )
  const movement = (variantId: number, locationId: number, kind: string, units: number) =>
    run(
      `INSERT INTO stock_movements (variant_id, location_id, kind, quantity, units, ref_type, created_at)
       VALUES (?, ?, ?, ?, ?, 'manual', ?)`,
      variantId,
      locationId,
      kind,
      units,
      units,
      NOW,
    )
  const reservation = (status: string, allocation: Allocation = []) =>
    run(
      `INSERT INTO checkout_reservations (public_id, cart_id, channel_id, snapshot, payment_method_id,
         status, expires_at, created_at, updated_at) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?)`,
      `rsv_${++n}`,
      channel,
      JSON.stringify({ allocation }),
      payment,
      status,
      NOW,
      NOW,
      NOW,
    )
  const order = (reservationId: number) => {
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
         placed_at, updated_at) VALUES (?, ?, ?, ?, ?, 'USD', 1000, 200, 1200, 0, 0, 'awaiting', 'en', ?, ?)`,
      `ord_${++n}`,
      `2026-${n}`,
      channel,
      customer,
      reservationId,
      NOW,
      NOW,
    )
  }
  const orderLine = (orderId: number, variantId: number, locationId: number, units: number) =>
    run(
      `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
         unit_price_gross, base_unit_price, quantity, stock_units, location_id)
       VALUES (?, ?, ?, 'Item', 'SKU', 500, 600, 500, ?, ?, ?)`,
      `itm_${++n}`,
      orderId,
      variantId,
      units,
      units,
      locationId,
    )
  const fulfillment = (orderId: number, state: string) =>
    run(
      `INSERT INTO fulfillments (public_id, order_id, state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      `ful_${++n}`,
      orderId,
      state,
      NOW,
      NOW,
    )
  const fulfillmentLine = (fulfillmentId: number, orderLineId: number, quantity: number) =>
    run(
      "INSERT INTO fulfillment_lines (fulfillment_id, order_line_id, quantity) VALUES (?, ?, ?)",
      fulfillmentId,
      orderLineId,
      quantity,
    )
  return {
    variant,
    location,
    level,
    movement,
    reservation,
    order,
    orderLine,
    fulfillment,
    fulfillmentLine,
  }
}

describeOnTargets("auditReserved", (getDb) => {
  const platform = () => sqlitePlatform(getDb())
  const audit = (input?: Parameters<typeof auditReserved>[1]) => auditReserved(platform(), input)

  it("reports no drift when counters match reservations, order lines and movements", async () => {
    const s = seed(getDb())
    const variant = s.variant()
    const loc = s.location()
    s.level(variant, loc, 10, 5)
    s.movement(variant, loc, "adjustment", 10)
    s.movement(variant, loc, "reservation", 5)
    s.reservation("active", [{ variantId: variant, locationId: loc, quantity: 3 }])
    // Settled order: 3 ordered, 1 shipped, so 2 are still reserved (3 + 2 = 5).
    const order = s.order(s.reservation("settled"))
    const line = s.orderLine(order, variant, loc, 3)
    s.fulfillmentLine(s.fulfillment(order, "shipped"), line, 1)

    await expect(audit()).resolves.toEqual({ checked: 1, drifts: [], nextCursor: null })
  })

  it("detects a reserved counter that does not match the open reservations", async () => {
    const s = seed(getDb())
    const variant = s.variant()
    const loc = s.location()
    s.level(variant, loc, 10, 5)
    s.movement(variant, loc, "adjustment", 10)
    s.movement(variant, loc, "reservation", 5)
    s.reservation("payment_pending", [{ variantId: variant, locationId: loc, quantity: 3 }])

    const { drifts } = await audit()
    expect(drifts).toEqual([
      { variantId: variant, locationId: loc, kind: "reserved", stored: 5, expected: 3 },
    ])
  })

  it("detects on_hand that does not match the movement ledger", async () => {
    const s = seed(getDb())
    const variant = s.variant()
    const loc = s.location()
    s.level(variant, loc, 12, 3)
    s.movement(variant, loc, "adjustment", 10)
    s.movement(variant, loc, "reservation", 3)
    s.reservation("active", [{ variantId: variant, locationId: loc, quantity: 3 }])

    const { drifts } = await audit()
    expect(drifts).toEqual([
      { variantId: variant, locationId: loc, kind: "on_hand", stored: 12, expected: 10 },
    ])
  })

  it("does not count a released reservation", async () => {
    const s = seed(getDb())
    const variant = s.variant()
    const loc = s.location()
    s.level(variant, loc, 10, 0)
    s.movement(variant, loc, "adjustment", 10)
    s.movement(variant, loc, "reservation", 3)
    s.movement(variant, loc, "release", -3)
    s.reservation("released", [{ variantId: variant, locationId: loc, quantity: 3 }])

    await expect(audit()).resolves.toEqual({ checked: 1, drifts: [], nextCursor: null })
  })

  it("pages every level exactly once", async () => {
    const s = seed(getDb())
    const loc = s.location()
    const variants = Array.from({ length: 5 }, (_, i) => {
      const variant = s.variant()
      s.level(variant, loc, i + 1, 0)
      s.movement(variant, loc, "adjustment", i)
      return variant
    })

    const counts: number[] = []
    const seen = new Set<number>()
    let cursor: AuditReservedCursor | undefined
    for (;;) {
      const result = await audit({ cursor, limit: 2 })
      counts.push(result.checked)
      for (const drift of result.drifts) seen.add(drift.variantId)
      if (!result.nextCursor) break
      cursor = result.nextCursor
    }

    expect(counts).toEqual([2, 2, 1])
    expect(seen.size).toBe(5)
    expect(variants.every((variant) => seen.has(variant))).toBe(true)
  })
})
