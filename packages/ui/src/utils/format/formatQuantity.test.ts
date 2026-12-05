import { describe, expect, it } from "vitest"
import { formatQuantity } from "./formatQuantity"

describe("formatQuantity", () => {
  it("groups thousands for en-US", () => {
    expect(formatQuantity(1234567, "en-US")).toBe("1,234,567")
  })

  it("groups thousands for de-DE", () => {
    expect(formatQuantity(1234567, "de-DE")).toBe("1.234.567")
  })

  it("leaves small numbers ungrouped", () => {
    expect(formatQuantity(999, "en-US")).toBe("999")
  })

  it("defaults to en-US when no locale is given", () => {
    expect(formatQuantity(1234567)).toBe("1,234,567")
  })
})
