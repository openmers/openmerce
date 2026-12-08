import { describe, expect, it } from "vitest"
import { decimalToMinor, minorToDecimal } from "./money"

describe("iyzico money strings", () => {
  it("turns integer minor units into decimal strings without floats", () => {
    expect(minorToDecimal(1050, "TRY")).toBe("10.50")
    expect(minorToDecimal(1, "TRY")).toBe("0.01")
    expect(minorToDecimal(100, "TRY")).toBe("1.00")
    expect(minorToDecimal(123456789, "USD")).toBe("1234567.89")
    expect(minorToDecimal(100, "JPY")).toBe("100")
    expect(minorToDecimal(1234, "KWD")).toBe("1.234")
  })

  it("parses decimal strings back to minor units", () => {
    expect(decimalToMinor("10.50", "TRY")).toBe(1050)
    expect(decimalToMinor("10.5", "TRY")).toBe(1050)
    expect(decimalToMinor("10", "TRY")).toBe(1000)
    expect(decimalToMinor(10.5, "TRY")).toBe(1050)
    expect(decimalToMinor("1.234", "KWD")).toBe(1234)
    expect(decimalToMinor("100", "JPY")).toBe(100)
  })

  it("rejects non-integer minor amounts and malformed decimals", () => {
    expect(() => minorToDecimal(10.5, "TRY")).toThrow()
    expect(() => decimalToMinor("ten", "TRY")).toThrow()
  })
})
