import { describe, expect, it } from "vitest"
import { MoneyError, sumSameCurrency } from "./sumSameCurrency"

describe("sumSameCurrency", () => {
  it("sums items in one currency", () => {
    expect(
      sumSameCurrency([
        { amount: 1000, currency: "USD" },
        { amount: 250, currency: "USD" },
      ]),
    ).toBe(1250)
    expect(sumSameCurrency([])).toBe(0)
  })

  it("rejects mixed currencies with a domain error", () => {
    const run = () =>
      sumSameCurrency([
        { amount: 1000, currency: "USD" },
        { amount: 250, currency: "EUR" },
      ])
    expect(run).toThrow(MoneyError)
    try {
      run()
    } catch (error) {
      expect(error).toMatchObject({ code: "CURRENCY_MISMATCH", status: 422 })
    }
  })
})
