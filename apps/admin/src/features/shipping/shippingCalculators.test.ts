import { describe, expect, it } from "vitest"
import { findCalculator, parseCalculatorArgs } from "./shippingCalculators"

describe("parseCalculatorArgs tiers", () => {
  it("rejects an empty amount instead of storing a free tier", () => {
    const def = findCalculator("weightTier")
    if (!def) throw new Error("weightTier missing")
    const result = parseCalculatorArgs(def, {
      tiers: [{ id: "t1", upTo: "1000", amount: " " }],
      fallbackAmount: "",
    })
    expect(result.args).toBeUndefined()
    expect(result.error).toContain("Tier 1")
  })
})
