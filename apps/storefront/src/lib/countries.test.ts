import { describe, expect, it } from "vitest"
import { COUNTRY_CODES, countryOptions } from "./countries"

describe("countryOptions", () => {
  it("covers the ISO 3166-1 alpha-2 list with unique two-letter codes", () => {
    expect(COUNTRY_CODES).toHaveLength(249)
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length)
    for (const code of COUNTRY_CODES) expect(code).toMatch(/^[A-Z]{2}$/)
  })

  it("localizes and sorts names in the page language", () => {
    const options = countryOptions("en")
    expect(options).toHaveLength(COUNTRY_CODES.length)
    expect(options.find((option) => option.code === "DE")?.name).toBe("Germany")
    const names = options.map((option) => option.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")))
  })

  it("falls back to English for an unsupported language tag", () => {
    const options = countryOptions("xx-not-a-region")
    expect(options.find((option) => option.code === "DE")?.name).toBe("Germany")
  })
})
