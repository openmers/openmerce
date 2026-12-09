import { describe, expect, it } from "vitest"
import {
  averageOrderValue,
  changeLabel,
  dayInTimeZone,
  percentChange,
  rangeForPreset,
  refundRate,
  shiftDay,
} from "./reportMath"

describe("reportMath", () => {
  it("cuts the day on the channel timezone, not UTC", () => {
    const now = Date.UTC(2026, 0, 10, 23, 30)
    expect(dayInTimeZone(now, "UTC")).toBe("2026-01-10")
    expect(dayInTimeZone(now, "Europe/Berlin")).toBe("2026-01-11")
    expect(dayInTimeZone(now, "Not/AZone")).toBe("2026-01-10")
  })

  it("shifts days across month boundaries", () => {
    expect(shiftDay("2026-01-01", -1)).toBe("2025-12-31")
    expect(shiftDay("2026-02-28", 1)).toBe("2026-03-01")
  })

  it("resolves presets and sorts a reversed custom range", () => {
    const today = "2026-05-10"
    expect(rangeForPreset("today", today, { from: "", to: "" })).toEqual({
      from: today,
      to: today,
    })
    expect(rangeForPreset("yesterday", today, { from: "", to: "" })).toEqual({
      from: "2026-05-09",
      to: "2026-05-09",
    })
    expect(rangeForPreset("last7", today, { from: "", to: "" })).toEqual({
      from: "2026-05-04",
      to: today,
    })
    expect(rangeForPreset("last30", today, { from: "", to: "" })).toEqual({
      from: "2026-04-11",
      to: today,
    })
    expect(rangeForPreset("custom", today, { from: "2026-05-08", to: "2026-05-03" })).toEqual({
      from: "2026-05-03",
      to: "2026-05-08",
    })
  })

  it("hides a delta when the previous value is zero", () => {
    expect(percentChange(120, 100)).toBeCloseTo(20)
    expect(percentChange(80, 100)).toBeCloseTo(-20)
    expect(percentChange(5, 0)).toBeNull()
    expect(changeLabel(null)).toBeNull()
    expect(changeLabel(20)).toBe("+20.0%")
    expect(changeLabel(-3.15)).toBe("-3.1%")
  })

  it("derives the average basket and refund rate without dividing by zero", () => {
    expect(averageOrderValue(5000, 2)).toBe(2500)
    expect(averageOrderValue(5000, 0)).toBeNull()
    expect(refundRate(500, 2000)).toBe(25)
    expect(refundRate(500, 0)).toBe(0)
  })
})
