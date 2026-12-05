import { describe, expect, it } from "vitest"
import { DEFAULT_REAUTH_WINDOW_MS, isRecentlyAuthenticated } from "./reauth"

const NOW = 1_700_000_000_000

describe("isRecentlyAuthenticated", () => {
  it("accepts a verification inside the ten minute window, boundary included", () => {
    expect(isRecentlyAuthenticated(NOW - 60_000, NOW)).toBe(true)
    expect(isRecentlyAuthenticated(NOW - DEFAULT_REAUTH_WINDOW_MS, NOW)).toBe(true)
    expect(isRecentlyAuthenticated(NOW, NOW)).toBe(true)
  })

  it("rejects a verification older than the window", () => {
    expect(isRecentlyAuthenticated(NOW - DEFAULT_REAUTH_WINDOW_MS - 1, NOW)).toBe(false)
  })

  it("treats a missing verification as not recent", () => {
    expect(isRecentlyAuthenticated(null, NOW)).toBe(false)
    expect(isRecentlyAuthenticated(undefined, NOW)).toBe(false)
  })

  it("treats a future timestamp (clock skew) as not recent", () => {
    expect(isRecentlyAuthenticated(NOW + 1, NOW)).toBe(false)
  })

  it("honours a custom window", () => {
    expect(isRecentlyAuthenticated(NOW - 30_000, NOW, 60_000)).toBe(true)
    expect(isRecentlyAuthenticated(NOW - 30_000, NOW, 10_000)).toBe(false)
  })

  it("rejects malformed input", () => {
    expect(() => isRecentlyAuthenticated(NOW, NOW, 0)).toThrow(RangeError)
    expect(() => isRecentlyAuthenticated(1.5, NOW)).toThrow(RangeError)
    expect(() => isRecentlyAuthenticated(NOW, 1.5)).toThrow(RangeError)
  })
})
