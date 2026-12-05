import { describe, expect, it } from "vitest"
import { signSegmentCookie, verifySegmentCookie } from "./segmentCookie"

const secret = "test-secret-at-least-32-characters"
const segment = "chn_0000000001|en|USD|1,2"

describe("segmentCookie", () => {
  it("round-trips a segment", async () => {
    const cookie = await signSegmentCookie(segment, { secret, now: 1000 })
    expect(await verifySegmentCookie(cookie, { secret, now: 1000 })).toBe(segment)
  })

  it("tampering with either part verifies to null (anonymous)", async () => {
    const cookie = await signSegmentCookie(segment, { secret, now: 1000 })
    const [payload, signature] = cookie.split(".") as [string, string]

    // Flip the first character: the last base64url character can carry unused padding bits.
    const changedPayload = `${payload.startsWith("A") ? "B" : "A"}${payload.slice(1)}.${signature}`
    expect(await verifySegmentCookie(changedPayload, { secret, now: 1000 })).toBeNull()

    const changedSignature = `${payload}.${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`
    expect(await verifySegmentCookie(changedSignature, { secret, now: 1000 })).toBeNull()
  })

  it("a different secret does not verify", async () => {
    const cookie = await signSegmentCookie(segment, { secret, now: 1000 })
    expect(await verifySegmentCookie(cookie, { secret: "another-secret", now: 1000 })).toBeNull()
  })

  it("missing and malformed cookies verify to null", async () => {
    expect(await verifySegmentCookie(undefined, { secret })).toBeNull()
    expect(await verifySegmentCookie("", { secret })).toBeNull()
    expect(await verifySegmentCookie("not-a-cookie", { secret })).toBeNull()
    expect(await verifySegmentCookie("a.b.c", { secret })).toBeNull()
  })

  it("an expired cookie verifies to null", async () => {
    const cookie = await signSegmentCookie(segment, { secret, now: 1000, ttlMs: 500 })
    expect(await verifySegmentCookie(cookie, { secret, now: 1499 })).toBe(segment)
    expect(await verifySegmentCookie(cookie, { secret, now: 1500 })).toBeNull()
  })

  it("signing is deterministic for the same input and expiry", async () => {
    const options = { secret, now: 1000, ttlMs: 10 }
    expect(await signSegmentCookie(segment, options)).toBe(
      await signSegmentCookie(segment, options),
    )
  })

  it("rejects an empty segment, an empty secret and an invalid ttl", async () => {
    await expect(signSegmentCookie("", { secret })).rejects.toThrow(RangeError)
    await expect(signSegmentCookie(segment, { secret: "" })).rejects.toThrow(RangeError)
    await expect(signSegmentCookie(segment, { secret, ttlMs: 0 })).rejects.toThrow(RangeError)
  })
})
