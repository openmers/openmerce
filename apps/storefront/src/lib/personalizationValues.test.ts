import { describe, expect, it } from "vitest"
import { personalizationLines } from "./personalizationValues"

describe("personalizationLines", () => {
  it("prints key/value rows with yes for true booleans", () => {
    expect(personalizationLines({ engraving: "Ada", gift: true, copies: 2 })).toEqual([
      { key: "engraving", text: "Ada" },
      { key: "gift", text: "yes" },
      { key: "copies", text: "2" },
    ])
  })

  it("returns no rows for null or an empty object", () => {
    expect(personalizationLines(null)).toEqual([])
    expect(personalizationLines(undefined)).toEqual([])
    expect(personalizationLines({})).toEqual([])
  })
})
