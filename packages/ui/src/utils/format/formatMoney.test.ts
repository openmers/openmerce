import { describe, expect, it } from "vitest"
import { formatMoney } from "./formatMoney"

describe("formatMoney", () => {
  it("uses no fraction digits for JPY", () => {
    expect(formatMoney(1234, "JPY", "en-US")).toBe("¥1,234")
  })

  it("uses two fraction digits for EUR", () => {
    expect(formatMoney(1234, "EUR", "en-US")).toBe("€12.34")
  })

  it("uses three fraction digits for KWD", () => {
    expect(formatMoney(1234, "KWD", "en-US")).toContain("1.234")
    expect(formatMoney(1234, "KWD", "en-US")).toContain("KWD")
  })

  it("keeps the sign of negative amounts", () => {
    expect(formatMoney(-1234, "EUR", "en-US")).toBe("-€12.34")
  })

  it("uses a decimal comma for de-DE", () => {
    expect(formatMoney(1234, "EUR", "de-DE")).toContain("12,34")
  })

  it("defaults to en-US when no locale is given", () => {
    expect(formatMoney(1234, "EUR")).toBe(formatMoney(1234, "EUR", "en-US"))
  })
})
