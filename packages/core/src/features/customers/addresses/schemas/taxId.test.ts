import { describe, expect, it } from "vitest"
import { addressSchema } from "./address"

const base = { addressLine1: "Main St 1", city: "Istanbul", country: "tr" }

describe("address tax id", () => {
  it("rejects a TR tax id with a bad checksum", () => {
    expect(addressSchema.safeParse({ ...base, taxId: "12345" }).success).toBe(false)
  })
  it("allows no tax id and non-TR ids", () => {
    expect(addressSchema.safeParse(base).success).toBe(true)
    expect(addressSchema.safeParse({ ...base, country: "DE", taxId: "DE123456789" }).success).toBe(
      true,
    )
  })
})
