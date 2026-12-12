import { describe, expect, it } from "vitest"
import {
  addressErrorMessage,
  addressStatusMessage,
  emptyAddressForm,
  parseAddressForm,
  parseVersion,
  toAddressFormModel,
  toAddressRows,
} from "./accountAddresses"

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

const ITEM = {
  id: "adr_1",
  label: "Home",
  firstName: "Ada",
  lastName: "Lovelace",
  company: null,
  addressLine1: "1 Main St",
  addressLine2: null,
  city: "London",
  region: "Greater London",
  district: null,
  postalCode: "W1",
  country: "GB",
  phone: "+44",
  taxId: null,
  taxIdType: null,
  isDefaultShipping: true,
  isDefaultBilling: false,
}

describe("address view model", () => {
  it("maps one address to a row with an encoded edit path and default badges", () => {
    const rows = toAddressRows([ITEM], "tr", "en")
    expect(rows[0]?.id).toBe("adr_1")
    expect(rows[0]?.title).toBe("Home")
    expect(rows[0]?.editPath).toBe("/tr/account/addresses/adr_1")
    expect(rows[0]?.isDefaultShipping).toBe(true)
    expect(rows[0]?.isDefaultBilling).toBe(false)
    expect(rows[0]?.lines).toContain("1 Main St")
    expect(rows[0]?.lines).toContain("W1, London, Greater London")
  })

  it("falls back to the name, then to the street line, for the title", () => {
    const unnamed = { ...ITEM, label: null }
    expect(toAddressRows([unnamed], "en", "en")[0]?.title).toBe("Ada Lovelace")
    const bare = { ...ITEM, label: null, firstName: null, lastName: null }
    expect(toAddressRows([bare], "en", "en")[0]?.title).toBe("1 Main St")
  })

  it("prefills the form from an address and gives an empty form for null", () => {
    const filled = toAddressFormModel(ITEM)
    expect(filled.city).toBe("London")
    expect(filled.addressLine2).toBe("")
    expect(emptyAddressForm()).toEqual(toAddressFormModel(null))
    expect(emptyAddressForm().country).toBe("")
  })
})

describe("address form parsing", () => {
  it("trims inputs, upper-cases the country and turns blanks into null", () => {
    const result = parseAddressForm(
      form({
        addressLine1: "  1 Main St ",
        city: " London ",
        country: " gb ",
        label: "  ",
        phone: " 123 ",
      }),
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.address).toMatchObject({
      addressLine1: "1 Main St",
      city: "London",
      country: "GB",
      label: null,
      phone: "123",
      region: null,
      company: null,
    })
  })

  it("rejects a missing required field or a country that is not two letters", () => {
    expect(parseAddressForm(form({ city: "London", country: "GB" }))).toEqual({
      ok: false,
      error: "invalid",
    })
    expect(parseAddressForm(form({ addressLine1: "1 Main", country: "GB" }))).toEqual({
      ok: false,
      error: "invalid",
    })
    expect(
      parseAddressForm(form({ addressLine1: "1 Main", city: "London", country: "GBR" })),
    ).toEqual({ ok: false, error: "invalid" })
  })

  it("reads a non-negative version and rejects anything else", () => {
    expect(parseVersion(form({ version: "4" }))).toBe(4)
    expect(parseVersion(form({ version: "-1" }))).toBeUndefined()
    expect(parseVersion(form({ version: "x" }))).toBeUndefined()
    expect(parseVersion(form({}))).toBeUndefined()
  })
})

describe("address messages", () => {
  it("maps known status and error codes and never echoes unknown status", () => {
    expect(addressStatusMessage("created")).toMatch(/added/)
    expect(addressStatusMessage("other")).toBeNull()
    expect(addressStatusMessage(null)).toBeNull()
    expect(addressErrorMessage("stale")).toMatch(/changed/)
    expect(addressErrorMessage("invalid")).toMatch(/fields/)
    expect(addressErrorMessage("other")).toMatch(/went wrong/)
    expect(addressErrorMessage(null)).toBeNull()
    expect(addressStatusMessage("constructor")).toBeNull()
    expect(addressErrorMessage("toString")).toMatch(/went wrong/)
  })
})
