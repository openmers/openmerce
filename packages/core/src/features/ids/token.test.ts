import { describe, expect, it } from "vitest"
import { generateToken, hashToken } from "./token"

describe("generateToken", () => {
  it("keeps the prefix and adds a base64url body of 32 random bytes", () => {
    const token = generateToken("oma_")
    expect(token.startsWith("oma_")).toBe(true)
    expect(token.slice("oma_".length)).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it("returns a unique token on every call", () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateToken("otk_")))
    expect(tokens.size).toBe(100)
  })
})

describe("hashToken", () => {
  it("is deterministic SHA-256 hex of length 64", async () => {
    const token = "oma_example"
    const hash = await hashToken(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).toBe(await hashToken(token))
    expect(hash).toBe("18871a7fc83ff7e24bd53341de999d6e18ad356f8f1a65263f138bdf302918f2")
  })

  it("matches the known SHA-256 of a token", async () => {
    expect(await hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    )
  })
})
