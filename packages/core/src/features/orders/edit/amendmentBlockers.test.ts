import { describe, expect, it } from "vitest"
import { added, changed, codes, facts, preview } from "./__testing__/amendmentFixtures"
import { evaluateAmendment } from "./amendmentPlan"

describe("evaluateAmendment added-line blockers", () => {
  it("refuses an unknown variant", () => {
    expect(evaluateAmendment(facts(), preview([added(1, "var_missing")])).blockers).toEqual([
      { code: "UNKNOWN_VARIANT", variantId: "var_missing" },
    ])
  })

  it("refuses a multi-unit or bundle variant", () => {
    expect(codes(facts({}, {}, { unitFactor: 6 }), preview([added(1)]))).toEqual(["ADD_MULTI_UNIT"])
    expect(codes(facts({}, {}, { baseVariantId: 5 }), preview([added(1)]))).toEqual([
      "ADD_MULTI_UNIT",
    ])
  })

  it("refuses more than any single location can sell", () => {
    expect(evaluateAmendment(facts(), preview([added(11)])).blockers).toEqual([
      { code: "INSUFFICIENT_STOCK", variantId: "var_new" },
    ])
  })
})

describe("evaluateAmendment stored-line blockers", () => {
  it("refuses a missing or unknown line id", () => {
    expect(evaluateAmendment(facts(), preview([changed(2, 1, "itm_x")])).blockers).toEqual([
      { code: "LINE_NOT_FOUND", lineId: "itm_x" },
    ])
    expect(evaluateAmendment(facts(), preview([changed(2, 1, null)])).blockers).toEqual([
      { code: "LINE_NOT_FOUND", lineId: "" },
    ])
  })

  it("refuses removing a line with downloads but allows lowering it", () => {
    const f = facts({}, { entitlementRows: 1 })
    expect(codes(f, preview([changed(2, 0)]))).toEqual(["LINE_HAS_DOWNLOADS"])
    expect(codes(f, preview([changed(2, 1)]))).toEqual([])
  })

  it("refuses a line with several tax rows", () => {
    expect(codes(facts({}, { taxRows: 2 }), preview([changed(2, 1)]))).toEqual([
      "MULTIPLE_TAX_ROWS",
    ])
  })

  it("refuses a line with any fulfillment", () => {
    expect(codes(facts({}, { fulfillmentRows: 1 }), preview([changed(2, 3)]))).toEqual([
      "LINE_FULFILLED",
    ])
  })

  it("refuses a multi-unit or bundle line", () => {
    expect(codes(facts({}, { unitFactor: 6 }), preview([changed(2, 1)]))).toEqual([
      "LINE_MULTI_UNIT",
    ])
    expect(codes(facts({}, { baseVariantId: 5 }), preview([changed(2, 1)]))).toEqual([
      "LINE_MULTI_UNIT",
    ])
  })

  it("refuses an increase beyond the line's sellable stock", () => {
    expect(evaluateAmendment(facts(), preview([changed(2, 8)])).blockers).toEqual([
      { code: "INSUFFICIENT_STOCK", variantId: "var_a" },
    ])
    expect(codes(facts(), preview([changed(2, 7)]))).toEqual([])
  })
})

describe("evaluateAmendment reservation blockers", () => {
  it("refuses stock moves when stock is held outside the reservation", () => {
    expect(codes(facts({ stockException: true }), preview([changed(2, 3)]))).toEqual([
      "STOCK_NOT_RESERVED",
    ])
    expect(codes(facts({ heldByOrder: true }), preview([changed(2, 1)]))).toEqual([
      "STOCK_NOT_RESERVED",
    ])
  })

  it("refuses a release the reservation does not cover", () => {
    expect(codes(facts({ allocation: [] }), preview([changed(2, 1)]))).toEqual([
      "RESERVATION_INSUFFICIENT",
    ])
  })

  it("collects every blocker and returns no plan", () => {
    const f = facts({ adjustments: 1, held: 2000, stockException: true })
    const result = evaluateAmendment(f, preview([changed(2, 3), added(1, "var_missing")]))
    expect(result.plan).toBeNull()
    expect(result.blockers.map((b) => b.code)).toEqual([
      "ORDER_HAS_DISCOUNTS",
      "TOTAL_BELOW_HELD",
      "UNKNOWN_VARIANT",
      "STOCK_NOT_RESERVED",
    ])
  })
})
