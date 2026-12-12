import { sql } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { orderChildStatements } from "./orderStatements"
import type { SettleSnapshot } from "./snapshot"

function snapshot(rateBp?: number): SettleSnapshot {
  return {
    currency: "USD",
    customerId: 1,
    companyId: null,
    lines: [
      {
        key: "k1",
        lineId: 1,
        variantId: 1,
        productId: 1,
        quantity: 1,
        priceList: "prl_1",
        priceType: "base",
        includesTax: true,
        baseUnitPrice: 5000,
        surcharge: 0,
        unitPrice: 5000,
        amount: 5000,
        taxCategoryId: 1,
        personalized: false,
        discount: 0,
        net: 4500,
        tax: 500,
        gross: 5000,
        taxRateIds: [1],
        personalization: null,
        rateBp,
      },
    ],
    shipping: {
      needsShipping: false,
      methodId: null,
      amount: 0,
      discount: 0,
      net: 0,
      tax: 0,
      gross: 0,
    },
    promotions: [],
    adjustments: [],
    totals: { subtotal: 5000, discount: 0, net: 4500, tax: 500, gross: 5000 },
    addresses: { shipping: null, billing: null },
    allocation: [],
    consents: {},
    legalPolicyVersion: null,
    legalPages: {},
    customerNote: null,
  }
}

function taxLineStatement(rateBp?: number) {
  const statements = orderChildStatements(snapshot(rateBp), sql`1`, sql`1 = 1`, "en", 0)
  const found = statements.find((s) => s.sql.includes('insert into "order_tax_lines"'))
  if (!found) throw new Error("missing tax line statement")
  return found
}

describe("orderChildStatements", () => {
  it("uses an explicit line rate when the tax was quoted externally", () => {
    const statement = taxLineStatement(1111)
    expect(statement.params).toContain(1111)
    expect(statement.sql).not.toContain("tax_rates")
  })

  it("still sums internal tax rate ids when the line carries no rate", () => {
    const statement = taxLineStatement()
    expect(statement.sql).toContain("tax_rates")
  })

  it("writes a customer-visibility note only when a note was left", () => {
    expect(orderChildStatements(snapshot(), sql`1`, sql`1 = 1`, "en", 0)).toHaveLength(2)
    const statements = orderChildStatements(
      { ...snapshot(), customerNote: "Leave at the door" },
      sql`1`,
      sql`1 = 1`,
      "en",
      0,
    )
    const note = statements.find((s) => s.sql.includes('insert into "order_notes"'))
    expect(note?.params).toEqual(expect.arrayContaining(["Leave at the door", "customer", 0]))
  })
})
