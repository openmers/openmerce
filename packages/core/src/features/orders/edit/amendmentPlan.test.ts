import { describe, expect, it } from "vitest"
import { OrderError } from "../types"
import { added, changed, codes, facts, preview } from "./__testing__/amendmentFixtures"
import { amendmentRefusalMessage, evaluateAmendment, planAmendment } from "./amendmentPlan"
import type { AmendmentBlocker } from "./types"

describe("evaluateAmendment plan", () => {
  it("reserves an increase and grows the allocation", () => {
    const { blockers, plan } = evaluateAmendment(facts(), preview([changed(2, 4)]))
    expect(blockers).toEqual([])
    expect(plan).toEqual({
      addedLocations: [],
      reserve: [{ variantId: 10, locationId: 1, quantity: 2 }],
      release: [],
      allocation: [{ variantId: 10, locationId: 1, quantity: 4 }],
    })
  })

  it("releases a decrease as a positive quantity", () => {
    const { plan } = evaluateAmendment(facts(), preview([changed(2, 1)]))
    expect(plan?.reserve).toEqual([])
    expect(plan?.release).toEqual([{ variantId: 10, locationId: 1, quantity: 1 }])
    expect(plan?.allocation).toEqual([{ variantId: 10, locationId: 1, quantity: 1 }])
  })

  it("drops a fully removed line from the allocation", () => {
    const { plan } = evaluateAmendment(facts(), preview([changed(2, 0)]))
    expect(plan?.release).toEqual([{ variantId: 10, locationId: 1, quantity: 2 }])
    expect(plan?.allocation).toEqual([])
  })

  it("ignores unchanged lines", () => {
    const { plan } = evaluateAmendment(facts(), preview([changed(2, 2)]))
    expect(plan).toEqual({
      addedLocations: [],
      reserve: [],
      release: [],
      allocation: [{ variantId: 10, locationId: 1, quantity: 2 }],
    })
  })

  it("places an added line at the first location with enough sellable stock", () => {
    const { plan } = evaluateAmendment(facts(), preview([added(3)]))
    expect(plan?.addedLocations).toEqual([2])
    expect(plan?.reserve).toEqual([{ variantId: 20, locationId: 2, quantity: 3 }])
    expect(plan?.allocation).toEqual([
      { variantId: 10, locationId: 1, quantity: 2 },
      { variantId: 20, locationId: 2, quantity: 3 },
    ])
  })

  it("counts earlier adds of the same variant against a location's sellable stock", () => {
    const f = facts({
      locations: [
        { variantId: 20, locationId: 1, sellable: 3 },
        { variantId: 20, locationId: 2, sellable: 10 },
      ],
    })
    const { plan } = evaluateAmendment(f, preview([added(2), added(2)]))
    expect(plan?.addedLocations).toEqual([1, 2])
    expect(plan?.reserve).toEqual([
      { variantId: 20, locationId: 1, quantity: 2 },
      { variantId: 20, locationId: 2, quantity: 2 },
    ])
  })

  it("adds an untracked variant without a location or stock move", () => {
    const { plan } = evaluateAmendment(
      facts({ stockException: true }, {}, { trackInventory: false }),
      preview([added(99)]),
    )
    expect(plan?.addedLocations).toEqual([null])
    expect(plan?.reserve).toEqual([])
    expect(plan?.release).toEqual([])
  })

  it("changes an untracked stored line without a stock move", () => {
    const { plan } = evaluateAmendment(
      facts({ allocation: [], heldByOrder: true }, { locationId: null }),
      preview([changed(2, 0)]),
    )
    expect(plan).toEqual({ addedLocations: [], reserve: [], release: [], allocation: [] })
  })
})

describe("evaluateAmendment money blockers", () => {
  it("refuses an order with discounts", () => {
    expect(codes(facts({ adjustments: 1 }), preview([changed(2, 4)]))).toEqual([
      "ORDER_HAS_DISCOUNTS",
    ])
  })

  it("refuses a new total below the held money", () => {
    // stored 1000, lines drop by 101 -> 899 is below 900 held
    const f = facts({ held: 900 })
    expect(codes(f, preview([changed(2, 1)], 1000, 899))).toEqual(["TOTAL_BELOW_HELD"])
  })

  it("accepts a new total equal to the held money", () => {
    const f = facts({ held: 900 })
    expect(evaluateAmendment(f, preview([changed(2, 1)], 1000, 900)).plan).not.toBeNull()
  })

  it("measures the total from the stored order gross, not the line totals", () => {
    // stored gross includes 500 shipping on top of the 1000 lines
    const f = facts({ totalGross: 1500, held: 1400 })
    expect(codes(f, preview([changed(2, 1)], 1000, 900))).toEqual([])
    expect(codes(f, preview([changed(2, 1)], 1000, 899))).toEqual(["TOTAL_BELOW_HELD"])
  })
})

describe("planAmendment", () => {
  it("returns the plan when nothing blocks", () => {
    expect(planAmendment(facts(), preview([changed(2, 4)])).reserve).toEqual([
      { variantId: 10, locationId: 1, quantity: 2 },
    ])
  })

  it("throws a CONFLICT with the first blocker's sentence", () => {
    const f = facts({ adjustments: 1, held: 2000 })
    let error: unknown
    try {
      planAmendment(f, preview([changed(2, 4)]))
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(OrderError)
    expect(error).toMatchObject({
      code: "CONFLICT",
      message: "amendment refused: the order has discounts",
    })
  })
})

describe("amendmentRefusalMessage", () => {
  const evaluated: AmendmentBlocker[] = [
    { code: "ORDER_HAS_DISCOUNTS" },
    { code: "TOTAL_BELOW_HELD" },
    { code: "UNKNOWN_VARIANT", variantId: "v" },
    { code: "LINE_NOT_FOUND", lineId: "l" },
    { code: "ADD_MULTI_UNIT", variantId: "v" },
    { code: "INSUFFICIENT_STOCK", variantId: "v" },
    { code: "LINE_HAS_DOWNLOADS", lineId: "l" },
    { code: "MULTIPLE_TAX_ROWS", lineId: "l" },
    { code: "LINE_FULFILLED", lineId: "l" },
    { code: "LINE_MULTI_UNIT", lineId: "l" },
    { code: "STOCK_NOT_RESERVED" },
    { code: "RESERVATION_INSUFFICIENT" },
  ]

  it("gives every evaluation blocker its own sentence", () => {
    const messages = evaluated.map(amendmentRefusalMessage)
    expect(new Set(messages).size).toBe(evaluated.length)
    for (const [i, message] of messages.entries()) {
      expect(message).not.toBe(evaluated[i]?.code)
    }
    expect(amendmentRefusalMessage({ code: "TOTAL_BELOW_HELD" })).toBe(
      "the new total is below the captured or authorized amount",
    )
  })

  it("falls back to the code for builder-only blockers", () => {
    expect(amendmentRefusalMessage({ code: "ORDER_NOT_PLACED", state: "cancelled" })).toBe(
      "ORDER_NOT_PLACED",
    )
    expect(amendmentRefusalMessage({ code: "INVALID_QUANTITY" })).toBe("INVALID_QUANTITY")
  })
})
