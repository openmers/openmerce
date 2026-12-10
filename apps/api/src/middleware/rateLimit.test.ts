import { describe, expect, it } from "vitest"
import { clientOf } from "./rateLimit"

const from = (headers: Record<string, string>) => (name: string) => headers[name]

describe("clientOf", () => {
  const spoofed = from({
    "cf-connecting-ip": "198.51.100.1",
    "x-real-ip": "198.51.100.2",
    "x-forwarded-for": "198.51.100.3",
  })

  it("ignores forwarding headers from a public peer", () => {
    expect(clientOf(spoofed, "203.0.113.9")).toBe("203.0.113.9")
  })

  it("takes the last public hop behind a private peer", () => {
    const header = from({ "x-forwarded-for": "198.51.100.3, 203.0.113.7, 10.0.0.2" })
    expect(clientOf(header, "127.0.0.1")).toBe("203.0.113.7")
    expect(clientOf(header, "::ffff:10.0.0.5")).toBe("203.0.113.7")
    expect(clientOf(from({}), "127.0.0.1")).toBe("127.0.0.1")
  })

  it("reads cf-connecting-ip only on Workers or behind Cloudflare", () => {
    expect(clientOf(spoofed, undefined)).toBe("198.51.100.1")
    expect(clientOf(spoofed, "203.0.113.9", true)).toBe("198.51.100.1")
    expect(clientOf(spoofed, "127.0.0.1")).toBe("198.51.100.3")
  })
})
