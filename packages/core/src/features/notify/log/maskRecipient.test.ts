import { describe, expect, it } from "vitest"
import { maskRecipient } from "./maskRecipient"

describe("maskRecipient", () => {
  it("masks the local part of an email and keeps the domain", () => {
    expect(maskRecipient("john.doe@example.com")).toBe("j***@example.com")
    expect(maskRecipient("a@b.test")).toBe("a***@b.test")
  })

  it("masks all but the last two digits of a phone number", () => {
    expect(maskRecipient("+90 532 123 45 67")).toBe("***67")
    expect(maskRecipient("5551234567")).toBe("***67")
  })

  it("never returns the full input", () => {
    for (const value of ["john.doe@example.com", "+905321234567", "a@b.test", "john@doe"]) {
      expect(maskRecipient(value)).not.toBe(value)
    }
  })

  it("falls back for empty or unusable values", () => {
    expect(maskRecipient("")).toBe("***")
    expect(maskRecipient("   ")).toBe("***")
    expect(maskRecipient("no-digits")).toBe("***")
    expect(maskRecipient("@example.com")).toBe("***")
  })
})
