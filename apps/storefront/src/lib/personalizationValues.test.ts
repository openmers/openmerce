import { describe, expect, it } from "vitest"
import { personalizationLines } from "./personalizationValues"

describe("personalizationLines", () => {
  it("prints key/value rows with yes for true booleans", () => {
    expect(personalizationLines({ engraving: "Ada", gift: true, copies: 2 })).toEqual([
      { key: "engraving", text: "Ada", imageUrl: null },
      { key: "gift", text: "yes", imageUrl: null },
      { key: "copies", text: "2", imageUrl: null },
    ])
  })

  it("hides the media id of an uploaded image", () => {
    expect(personalizationLines({ photo: "med_0123456789AB" })).toEqual([
      { key: "photo", text: "image attached", imageUrl: null },
    ])
  })

  it("attaches the signed link of an uploaded image when the API returns one", () => {
    expect(
      personalizationLines(
        { photo: "med_0123456789AB", engraving: "Ada" },
        { photo: "https://media.test/signed" },
      ),
    ).toEqual([
      { key: "photo", text: "image attached", imageUrl: "https://media.test/signed" },
      { key: "engraving", text: "Ada", imageUrl: null },
    ])
  })

  it("returns no rows for null or an empty object", () => {
    expect(personalizationLines(null)).toEqual([])
    expect(personalizationLines(undefined)).toEqual([])
    expect(personalizationLines({})).toEqual([])
  })
})
