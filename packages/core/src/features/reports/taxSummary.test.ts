import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { seed } from "./__testing__/fixtures"
import { insertLine, insertOrder, insertRefund, insertTaxLine } from "./__testing__/orderRows"
import { reportTaxSummary } from "./admin/taxSummary"

describeOnTargets("tax summary", (getDb) => {
  it("groups sales and refunds by rate and keeps the order-level cent invariants", async () => {
    const db = getDb()
    const s = seed(db)
    const platform = sqlitePlatform(db)

    // Discounted + shipped order with two rates: 900 net @20%, 1800 net @10%, 600 shipping gross
    // (100 tax @20%). subtotal_net 2700, tax_total 460, total_gross 3660.
    const order = insertOrder(db, s, {
      publicId: "ord_a",
      number: "A-1",
      currency: "USD",
      subtotalNet: 2700,
      taxTotal: 460,
      totalGross: 3660,
      shippingTotal: 600,
    })
    const lineA = insertLine(db, order, s.variant, "itm_a", 900, 1080)
    const lineB = insertLine(db, order, s.variant, "itm_b", 1800, 1980)
    insertTaxLine(db, order, lineA, 2000, 180)
    insertTaxLine(db, order, lineB, 1000, 180)
    db.prepare(
      `INSERT INTO order_shipping_lines (order_id, method_name, amount) VALUES (?, 'Std', 600)`,
    ).run(order)
    insertTaxLine(db, order, null, 2000, 100)

    // Fully untaxed order: 500 net lands on rateBp 0.
    const untaxed = insertOrder(db, s, {
      publicId: "ord_b",
      number: "B-1",
      currency: "USD",
      subtotalNet: 500,
      taxTotal: 0,
      totalGross: 500,
      shippingTotal: 0,
    })
    insertLine(db, untaxed, s.variant, "itm_c", 500, 500)

    // A cancelled order must not appear in the sales columns.
    insertOrder(db, s, {
      publicId: "ord_c",
      number: "C-1",
      currency: "USD",
      subtotalNet: 1000,
      taxTotal: 200,
      totalGross: 1200,
      shippingTotal: 0,
      state: "cancelled",
    })

    // Full refund of the first order; lines mirror the stored tax split.
    insertRefund(db, s, order, "USD", 3660, [
      { orderLineId: lineA, rateBp: 2000, amount: 180, refundTax: 180 },
      { orderLineId: null, rateBp: 2000, amount: 100, refundTax: 100 },
      { orderLineId: lineB, rateBp: 1000, amount: 180, refundTax: 180 },
    ])

    const view = await reportTaxSummary(platform, s.channel, {
      from: "2026-01-02",
      to: "2026-01-02",
    })
    const usd = view.currencies.find((row) => row.currency === "USD")
    expect(usd?.rates).toEqual([
      { rateBp: 0, salesBase: 500, salesTax: 0, refundBase: 0, refundTax: 0 },
      { rateBp: 1000, salesBase: 1800, salesTax: 180, refundBase: 1800, refundTax: 180 },
      { rateBp: 2000, salesBase: 1400, salesTax: 280, refundBase: 1400, refundTax: 280 },
    ])
  })

  it("keeps Σ(base + tax) equal to orders.total_gross and Σ(refund base + tax) equal to the refund", async () => {
    const db = getDb()
    const s = seed(db)
    const platform = sqlitePlatform(db)
    const order = insertOrder(db, s, {
      publicId: "ord_x",
      number: "X-1",
      currency: "EUR",
      subtotalNet: 2700,
      taxTotal: 460,
      totalGross: 3660,
      shippingTotal: 600,
    })
    const a = insertLine(db, order, s.variant, "itm_x1", 900, 1080)
    const b = insertLine(db, order, s.variant, "itm_x2", 1800, 1980)
    insertTaxLine(db, order, a, 2000, 180)
    insertTaxLine(db, order, b, 1000, 180)
    db.prepare(
      `INSERT INTO order_shipping_lines (order_id, method_name, amount) VALUES (?, 'Std', 600)`,
    ).run(order)
    insertTaxLine(db, order, null, 2000, 100)
    insertRefund(db, s, order, "EUR", 3660, [
      { orderLineId: a, rateBp: 2000, amount: 180, refundTax: 180 },
      { orderLineId: null, rateBp: 2000, amount: 100, refundTax: 100 },
      { orderLineId: b, rateBp: 1000, amount: 180, refundTax: 180 },
    ])

    const view = await reportTaxSummary(platform, s.channel, {
      from: "2026-01-02",
      to: "2026-01-02",
    })
    const rates = view.currencies.find((row) => row.currency === "EUR")?.rates ?? []
    const sales = rates.reduce((n, row) => n + row.salesBase + row.salesTax, 0)
    const refunded = rates.reduce((n, row) => n + row.refundBase + row.refundTax, 0)
    expect(sales).toBe(3660)
    expect(refunded).toBe(3660)
  })

  it("keeps the exact order net when rounded unit prices do not add up", async () => {
    const db = getDb()
    const s = seed(db)
    const order = insertOrder(db, s, {
      publicId: "ord_r",
      number: "R-1",
      currency: "USD",
      subtotalNet: 1000,
      taxTotal: 200,
      totalGross: 1200,
      shippingTotal: 0,
    })
    const line = insertLine(db, order, s.variant, "itm_r", 333, 400, 3)
    insertTaxLine(db, order, line, 2000, 200)
    insertRefund(db, s, order, "USD", 600, [{ rateBp: 2000, refundTax: 100 }])

    const view = await reportTaxSummary(sqlitePlatform(db), s.channel, {
      from: "2026-01-02",
      to: "2026-01-02",
    })

    expect(view.currencies[0]?.rates).toEqual([
      { rateBp: 2000, salesBase: 1000, salesTax: 200, refundBase: 500, refundTax: 100 },
    ])
  })
})
