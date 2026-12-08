import { describe, expect, it } from "vitest"
import { authorizationHeaders, hmacHex, newRandomKey, verifyHmacHex } from "./signature"

const encoder = new TextEncoder()

/** Independent HMAC-SHA256 helper used only to check the module's output. */
async function expectedHmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message))
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

describe("IYZWSv2 signing", () => {
  it("signs randomKey + uriPath + body and base64-encodes the authorization fields", async () => {
    const apiKey = "fake-api-key"
    const secretKey = "fake-secret-key"
    const path = "/payment/refund"
    const body = '{"price":"10.50"}'
    const randomKey = "0123456789abcdef"

    const header = await authorizationHeaders(apiKey, secretKey, path, body, randomKey)
    const signature = await expectedHmacHex(secretKey, randomKey + path + body)
    const plain = `apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`

    expect(header.randomKey).toBe(randomKey)
    expect(header.authorization).toBe(`IYZWSv2 ${btoa(plain)}`)
    // The secret only keys the HMAC; it is never part of the header content.
    expect(header.authorization).not.toContain(secretKey)
  })

  it("verifies a hex signature in constant-time form", async () => {
    const signature = await hmacHex("fake-secret-key", "payload")
    expect(await verifyHmacHex("fake-secret-key", "payload", signature)).toBe(true)
    expect(await verifyHmacHex("fake-secret-key", "other", signature)).toBe(false)
    const tampered = signature.slice(0, -1) + (signature.endsWith("0") ? "1" : "0")
    expect(await verifyHmacHex("fake-secret-key", "payload", tampered)).toBe(false)
    expect(await verifyHmacHex("fake-secret-key", "payload", "not-hex")).toBe(false)
  })

  it("generates a 16-character hex nonce", () => {
    expect(newRandomKey()).toMatch(/^[0-9a-f]{16}$/)
  })
})
