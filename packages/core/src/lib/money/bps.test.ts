import { describe, expect, it } from "vitest"
import { applyBps, BPS_ONE } from "./bps"

describe("applyBps", () => {
  it("applies a basis-point rate to a minor-unit amount", () => {
    expect(BPS_ONE).toBe(10_000)
    expect(applyBps(1000, 2000)).toBe(200)
    expect(applyBps(1999, 2000)).toBe(400)
    expect(applyBps(1000, 0)).toBe(0)
    expect(applyBps(1000, 10_000)).toBe(1000)
  })

  it("rounds the result through roundLine (half away from zero)", () => {
    expect(applyBps(5, 5000)).toBe(3)
    expect(applyBps(-5, 5000)).toBe(-3)
  })
})
