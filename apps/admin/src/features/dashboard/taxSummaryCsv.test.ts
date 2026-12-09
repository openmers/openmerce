import { describe, expect, it } from "vitest"
import { buildTaxSummaryCsv, formatMinorUnits, type TaxSummaryCurrencyRow } from "./taxSummaryCsv"

describe("tax summary CSV", () => {
  it("writes decimal major units using the currency's fraction digits", () => {
    expect(formatMinorUnits(1400, 2)).toBe("14.00")
    expect(formatMinorUnits(1234, 3)).toBe("1.234")
    expect(formatMinorUnits(1400, 0)).toBe("1400")
  })

  it("emits one row per currency and rate with a fixed header", () => {
    const currencies: TaxSummaryCurrencyRow[] = [
      {
        currency: "USD",
        rates: [
          { rateBp: 0, salesBase: 500, salesTax: 0, refundBase: 0, refundTax: 0 },
          { rateBp: 2000, salesBase: 1400, salesTax: 280, refundBase: 1400, refundTax: 280 },
        ],
      },
      {
        currency: "KWD",
        rates: [{ rateBp: 1000, salesBase: 1234, salesTax: 123, refundBase: 0, refundTax: 0 }],
      },
    ]
    const rows = buildTaxSummaryCsv(currencies).split("\n")
    expect(rows[0]).toBe("Currency,Rate (bp),Sales base,Sales tax,Refund base,Refund tax")
    expect(rows[1]).toBe("USD,0,5.00,0.00,0.00,0.00")
    expect(rows[2]).toBe("USD,2000,14.00,2.80,14.00,2.80")
    expect(rows[3]).toBe("KWD,1000,1.234,0.123,0.000,0.000")
  })

  it("guards formula injection and quotes cells with special characters", () => {
    const currencies: TaxSummaryCurrencyRow[] = [
      {
        currency: "=cmd()",
        rates: [{ rateBp: 0, salesBase: 0, salesTax: 0, refundBase: 0, refundTax: 0 }],
      },
    ]
    const rows = buildTaxSummaryCsv(currencies).split("\n")
    expect(rows[1]).toBe("'=cmd(),0,0.00,0.00,0.00,0.00")
  })
})
