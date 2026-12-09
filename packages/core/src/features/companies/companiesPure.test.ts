import { describe, expect, it } from "vitest"
import { can } from "./can"
import { applyRepDiscount } from "./onBehalf/applyRepDiscount"
import { validateTaxIdFormat } from "./validateTaxIdFormat"

describe("companies", () => {
  it("can", () => {
    expect(can("buyer", "order")).toBe(true)
    expect(can("viewer", "order")).toBe(false)
    expect(can("approver", "manage_members")).toBe(false)
  })
  it("validateTaxIdFormat TR", () => {
    expect(validateTaxIdFormat("TR", "1234567891")).toBe(false)
    expect(validateTaxIdFormat("TR", "10000000146")).toBe(true) // known-valid TCKN
    expect(validateTaxIdFormat("TR", "1111111114")).toBe(true) // known-valid VKN
    expect(validateTaxIdFormat("TR", "abc")).toBe(false)
    expect(validateTaxIdFormat("DE", "DE123456789")).toBe(true)
  })
  it("applyRepDiscount caps by percent", () => {
    expect(applyRepDiscount(10000, 1000, 10)).toEqual({ ok: true, amount: 1000 })
    expect(applyRepDiscount(10000, 1001, 10)).toEqual({ ok: false, maxAmount: 1000 })
  })
})
