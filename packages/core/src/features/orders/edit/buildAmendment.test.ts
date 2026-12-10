import { describe, expect, it } from "vitest"
import {
  type AmendmentInput,
  type AmendmentLine,
  type AmendmentVariant,
  buildAmendment,
} from "./buildAmendment"

const line = (overrides: Partial<AmendmentLine> = {}): AmendmentLine => ({
  lineId: "itm_1",
  variantId: "var_1",
  name: "Pen",
  sku: "PEN-1",
  quantity: 1,
  shippedQuantity: 0,
  unitPriceNet: 1000,
  unitPriceGross: 1000,
  taxRateBp: 0,
  taxAmount: 0,
  includesTax: false,
  unitFactor: 1,
  ...overrides,
})

const variant = (overrides: Partial<AmendmentVariant> = {}): AmendmentVariant => ({
  variantId: "var_2",
  name: "Notebook",
  sku: "NOTE-1",
  unitPriceNet: 500,
  unitPriceGross: 500,
  taxRateBp: 0,
  includesTax: false,
  unitFactor: 1,
  ...overrides,
})

const input = (overrides: Partial<AmendmentInput> = {}): AmendmentInput => ({
  state: "placed",
  currency: "USD",
  lines: [line({ quantity: 2 })],
  variants: [],
  edits: [],
  ...overrides,
})

describe("buildAmendment", () => {
  it("changes quantity, extends line totals and reports the stock unit delta", () => {
    const preview = buildAmendment(
      input({ edits: [{ kind: "quantity", lineId: "itm_1", quantity: 5 }] }),
    )
    expect(preview.blockers).toEqual([])
    expect(preview.totals.before).toEqual({ net: 2000, tax: 0, gross: 2000 })
    expect(preview.totals.after).toEqual({ net: 5000, tax: 0, gross: 5000 })
    expect(preview.stockDelta).toEqual([{ variantId: "var_1", units: 3 }])
    expect(preview.lines[0]).toMatchObject({
      change: "increased",
      before: { quantity: 2 },
      after: { quantity: 5 },
    })
  })

  it("rounds tax once per line, not per unit", () => {
    const preview = buildAmendment(
      input({
        lines: [
          line({
            quantity: 1,
            unitPriceNet: 333,
            unitPriceGross: 400,
            taxRateBp: 2000,
            taxAmount: 67,
          }),
        ],
        edits: [{ kind: "quantity", lineId: "itm_1", quantity: 3 }],
      }),
    )
    // 333 * 10% = 66.6 -> 67; 999 * 20% -> 200 (not round(66.6) * 3 = 201)
    expect(preview.totals.before).toEqual({ net: 333, tax: 67, gross: 400 })
    expect(preview.totals.after).toEqual({ net: 999, tax: 200, gross: 1199 })
  })

  it("keeps an inclusive line inclusive when the flag is recovered from stored tax", () => {
    const preview = buildAmendment(
      input({
        lines: [
          line({
            quantity: 1,
            unitPriceNet: 1000,
            unitPriceGross: 1200,
            taxRateBp: 2000,
            taxAmount: 200,
            includesTax: true,
          }),
        ],
        edits: [{ kind: "quantity", lineId: "itm_1", quantity: 2 }],
      }),
    )
    expect(preview.totals.after).toEqual({ net: 2000, tax: 400, gross: 2400 })
  })

  it("removes a line and takes its stock units back", () => {
    const preview = buildAmendment(
      input({
        lines: [line({ quantity: 3, unitFactor: 2 })],
        edits: [{ kind: "remove", lineId: "itm_1" }],
      }),
    )
    expect(preview.blockers).toEqual([])
    expect(preview.totals.after).toEqual({ net: 0, tax: 0, gross: 0 })
    expect(preview.stockDelta).toEqual([{ variantId: "var_1", units: -6 }])
    expect(preview.lines[0]).toMatchObject({ change: "removed", after: null })
  })

  it("adds a variant line at its current price and adds stock", () => {
    const preview = buildAmendment(
      input({
        variants: [variant({ unitPriceNet: 500, unitPriceGross: 500, unitFactor: 2 })],
        edits: [{ kind: "add", variantId: "var_2", quantity: 2 }],
      }),
    )
    expect(preview.totals.after).toEqual({ net: 3000, tax: 0, gross: 3000 })
    expect(preview.stockDelta).toEqual([{ variantId: "var_2", units: 4 }])
    expect(preview.lines[1]).toMatchObject({ lineId: null, change: "added", before: null })
  })

  it("blocks a non-placed order, shipped lines, unknown refs and bad quantities", () => {
    const preview = buildAmendment(
      input({
        state: "completed",
        lines: [
          line({ quantity: 4, shippedQuantity: 4 }),
          line({ lineId: "itm_2", variantId: "var_3" }),
        ],
        variants: [],
        edits: [
          { kind: "quantity", lineId: "itm_1", quantity: 2 },
          { kind: "quantity", lineId: "itm_1", quantity: 5 },
          { kind: "quantity", lineId: "itm_2", quantity: 0 },
          { kind: "remove", lineId: "missing" },
          { kind: "add", variantId: "var_unknown", quantity: 1 },
          { kind: "add", variantId: "var_2", quantity: 0 },
        ],
      }),
    )
    expect(preview.blockers.map((blocker) => blocker.code)).toEqual([
      "ORDER_NOT_PLACED",
      "BELOW_SHIPPED",
      "LINE_SHIPPED",
      "INVALID_QUANTITY",
      "LINE_NOT_FOUND",
      "UNKNOWN_VARIANT",
      "INVALID_QUANTITY",
    ])
    // Blocked edits are not applied: the after state stays the current one.
    expect(preview.lines[0]?.change).toBe("unchanged")
    expect(preview.totals.after).toEqual(preview.totals.before)
    expect(preview.stockDelta).toEqual([])
  })
})
