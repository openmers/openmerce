import { describe, expect, it } from "vitest"
import { statusLabel } from "./statusLabel"

describe("statusLabel", () => {
  it("maps known state codes to readable text", () => {
    expect(statusLabel("placed")).toBe("Placed")
    expect(statusLabel("partially_refunded")).toBe("Partially refunded")
    expect(statusLabel("partially_fulfilled")).toBe("Partially fulfilled")
    expect(statusLabel("requested")).toBe("Requested")
  })

  it("falls back to the raw code for unknown or inherited keys", () => {
    expect(statusLabel("something_new")).toBe("something_new")
    expect(statusLabel("toString")).toBe("toString")
    expect(statusLabel("")).toBe("")
  })
})
