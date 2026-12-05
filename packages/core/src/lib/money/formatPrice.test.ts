import { describe, expect, it } from "vitest"
import { formatPrice } from "./formatPrice"

describe("formatPrice", () => {
  it("uses the currency's fraction digits", () => {
    expect(formatPrice(1234, "USD")).toBe("$12.34")
    expect(formatPrice(5, "USD")).toBe("$0.05")
    expect(formatPrice(1234, "JPY")).toBe("¥1,234")
    expect(formatPrice(1234, "KWD")).toContain("1.234")
  })

  it("accepts a locale override", () => {
    expect(formatPrice(1234, "EUR", "de-DE")).toMatch(/^12,34\s€$/u)
  })
})
