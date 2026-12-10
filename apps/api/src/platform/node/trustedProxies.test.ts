import { describe, expect, it } from "vitest"
import { clientOf } from "../../middleware/rateLimit"
import { trustedProxies } from "./trustedProxies"

describe("trustedProxies", () => {
  const trusted = trustedProxies("127.0.0.1, 198.51.100.0/24")

  it("matches listed addresses and ranges, IPv4-mapped included", () => {
    expect(trusted("127.0.0.1")).toBe(true)
    expect(trusted("::ffff:198.51.100.7")).toBe(true)
    expect(trusted("10.0.0.9")).toBe(false)
    expect(trusted("not-an-ip")).toBe(false)
  })

  it("rejects a malformed entry", () => {
    expect(() => trustedProxies("localhost")).toThrow("not an IP")
    expect(() => trustedProxies("10.0.0.0/99")).toThrow()
  })

  it("narrows the limiter: unlisted LAN peers lose, listed public hops are skipped", () => {
    const header = (name: string) =>
      name === "x-forwarded-for" ? "203.0.113.7, 198.51.100.20" : undefined
    expect(clientOf(header, "10.0.0.9", false, trusted)).toBe("10.0.0.9")
    expect(clientOf(header, "127.0.0.1", false, trusted)).toBe("203.0.113.7")
  })
})
