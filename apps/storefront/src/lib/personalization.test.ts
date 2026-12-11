import { describe, expect, it } from "vitest"
import { personalizationFromFormData, toPersonalization } from "./personalization"

const definition = {
  enabled: true,
  fields: [
    { key: "engraving", type: "text", label: { en: "Engraving", tr: "Kazıma" }, required: true },
    { key: "color", type: "select", options: ["red", "blue"] },
    { key: "gift", type: "boolean", label: "Gift wrap" },
    { key: "photo", type: "image" },
  ],
}

describe("toPersonalization", () => {
  it("resolves labels and text defaults for the requested language", () => {
    const model = toPersonalization(definition, "tr")
    expect(model?.fields).toEqual([
      {
        key: "engraving",
        type: "text",
        label: "Kazıma",
        required: true,
        maxLength: 250,
        pattern: null,
        multiline: false,
      },
      { key: "color", type: "select", label: "color", required: false, options: ["red", "blue"] },
      { key: "gift", type: "boolean", label: "Gift wrap", required: false },
      { key: "photo", type: "image", label: "photo", required: false },
    ])
  })

  it("returns null for a disabled, missing or malformed definition", () => {
    expect(toPersonalization({ enabled: false }, "en")).toBeNull()
    expect(toPersonalization(null, "en")).toBeNull()
    expect(toPersonalization({ enabled: true, fields: [] }, "en")).toBeNull()
    expect(toPersonalization({ enabled: true }, "en")).toBeNull()
  })
})

describe("personalizationFromFormData", () => {
  function form(entries: [string, string][]): FormData {
    const data = new FormData()
    for (const [key, value] of entries) data.set(key, value)
    return data
  }

  it("rebuilds typed values and drops empty fields", () => {
    const value = personalizationFromFormData(
      form([
        ["personalization[text][engraving]", "  Ada  "],
        ["personalization[select][color]", "red"],
        ["personalization[boolean][gift]", "on"],
        ["personalization[text][blank]", ""],
        ["quantity", "2"],
      ]),
    )
    expect(value).toEqual({ engraving: "Ada", color: "red", gift: true })
  })

  it("is undefined when the form has no personalization fields", () => {
    expect(personalizationFromFormData(form([["quantity", "1"]]))).toBeUndefined()
    expect(personalizationFromFormData(form([["personalization[text][x]", "   "]]))).toBeUndefined()
  })
})
