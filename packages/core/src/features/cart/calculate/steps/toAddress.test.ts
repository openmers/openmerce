import { describe, expect, it } from "vitest"
import { toAddress } from "./quoteShipping"

describe("toAddress", () => {
  it("reads the shop API's `country` key", () => {
    expect(toAddress({ country: "DE", region: "BE" })).toEqual({ country: "DE", region: "BE" })
  })

  it("still reads `country_code`", () => {
    expect(toAddress({ country_code: "TR" })).toEqual({ country: "TR", region: null })
  })

  it("is null without a country", () => {
    expect(toAddress({ city: "Berlin" })).toBeNull()
    expect(toAddress(null)).toBeNull()
  })
})
