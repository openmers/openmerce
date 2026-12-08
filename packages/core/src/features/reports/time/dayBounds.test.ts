import { describe, expect, it } from "vitest"
import { addDays, dayBounds } from "./dayBounds"

const HOUR = 3_600_000

describe("dayBounds", () => {
  it("returns the half-open window of a zone-local day", () => {
    const [start, end] = dayBounds("2026-01-02", "Europe/Istanbul")
    // UTC+3: local midnight is 21:00 UTC the previous day.
    expect(start).toBe(Date.UTC(2026, 0, 1, 21))
    expect(end).toBe(Date.UTC(2026, 0, 2, 21))
    expect(end - start).toBe(24 * HOUR)
  })

  it("is 23 hours on spring-forward and 25 hours on fall-back", () => {
    const [startSpring, endSpring] = dayBounds("2026-03-29", "Europe/Berlin")
    expect(endSpring - startSpring).toBe(23 * HOUR)
    const [startFall, endFall] = dayBounds("2026-10-25", "Europe/Berlin")
    expect(endFall - startFall).toBe(25 * HOUR)
  })

  it("falls back to UTC for an invalid zone", () => {
    const [start, end] = dayBounds("2026-01-02", "Not/AZone")
    expect(start).toBe(Date.UTC(2026, 0, 2))
    expect(end).toBe(Date.UTC(2026, 0, 3))
  })

  it("adds calendar days across month and year boundaries", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01")
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28")
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
  })
})
