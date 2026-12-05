import { describe, expect, it } from "vitest"
import { parseSignatureHeader, signPayload, verifySignature } from "./signPayload"

const NOW = 1_700_000_000_000
const SECRET = "whsec_test_only"

describe("webhook signatures", () => {
  it("signs t.body with HMAC-SHA256 and verifies the round trip", async () => {
    const body = JSON.stringify({ order: "ord_1" })
    const signed = await signPayload(SECRET, body, NOW)
    expect(signed.timestamp).toBe(Math.floor(NOW / 1000))
    expect(signed.header).toMatch(/^t=\d{10},v1=[0-9a-f]{64}$/)
    expect(await verifySignature(signed.header, body, SECRET, NOW)).toBe(true)
  })

  it("rejects a tampered body, the wrong secret and an old timestamp", async () => {
    const body = JSON.stringify({ order: "ord_1" })
    const signed = await signPayload(SECRET, body, NOW)
    expect(await verifySignature(signed.header, `${body} `, SECRET, NOW)).toBe(false)
    expect(await verifySignature(signed.header, body, "whsec_other", NOW)).toBe(false)
    expect(await verifySignature(signed.header, body, SECRET, NOW + 301_000)).toBe(false)
    // A five-minute-old signature is still inside the tolerance.
    expect(await verifySignature(signed.header, body, SECRET, NOW + 300_000)).toBe(true)
  })

  it("parses multiple v1 values and ignores malformed headers", async () => {
    const a = "a".repeat(64)
    const b = "b".repeat(64)
    const parsed = parseSignatureHeader(`t=1700000000,v1=${a},v1=${b}`)
    expect(parsed).toEqual({ timestamp: 1_700_000_000, signatures: [a, b] })
    expect(parseSignatureHeader("v1=deadbeef")).toBeNull()
    expect(parseSignatureHeader("t=x,v1=deadbeef")).toBeNull()
  })
})
