import { describe, expect, it } from "vitest"
import { roundLine } from "./roundLine"

describe("roundLine", () => {
  it("rounds halves away from zero", () => {
    expect(roundLine(0.5)).toBe(1)
    expect(roundLine(1.5)).toBe(2)
    expect(roundLine(2.5)).toBe(3)
    expect(roundLine(-0.5)).toBe(-1)
    expect(roundLine(-2.5)).toBe(-3)
  })

  it("rounds non-halves to the nearest integer", () => {
    expect(roundLine(2.4)).toBe(2)
    expect(roundLine(2.6)).toBe(3)
    expect(roundLine(-2.4)).toBe(-2)
    expect(roundLine(-2.6)).toBe(-3)
  })

  it("keeps integers and rejects non-finite input", () => {
    expect(roundLine(0)).toBe(0)
    expect(roundLine(-7)).toBe(-7)
    expect(() => roundLine(Number.NaN)).toThrow(RangeError)
    expect(() => roundLine(Number.POSITIVE_INFINITY)).toThrow(RangeError)
  })
})
