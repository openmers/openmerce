import { describe, expect, it } from "vitest"
import { channelDay } from "./channelDay"

const at = (iso: string) => Date.parse(iso)

describe("channelDay", () => {
  it("uses the channel time zone, not UTC", () => {
    // 2026-01-01T23:30Z is already 2026-01-02 in UTC+3 (Europe/Istanbul).
    expect(channelDay(at("2026-01-01T23:30:00Z"), "Europe/Istanbul")).toBe("2026-01-02")
    expect(channelDay(at("2026-01-01T23:30:00Z"), "UTC")).toBe("2026-01-01")
  })

  it("keeps the earlier UTC day just before the boundary", () => {
    expect(channelDay(at("2026-01-01T20:59:59Z"), "Europe/Istanbul")).toBe("2026-01-01")
    expect(channelDay(at("2026-01-01T21:00:00Z"), "Europe/Istanbul")).toBe("2026-01-02")
  })

  it("falls back to UTC for an invalid or empty zone", () => {
    expect(channelDay(at("2026-01-01T23:30:00Z"), "Not/AZone")).toBe("2026-01-01")
    expect(channelDay(at("2026-01-01T23:30:00Z"), "")).toBe("2026-01-01")
  })
})
