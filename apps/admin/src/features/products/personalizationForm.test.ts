import { describe, expect, it } from "vitest"
import {
  emptyPersonalizationField,
  type PersonalizationFieldValues,
  type PersonalizationValues,
  personalizationChanged,
  personalizationError,
  toPersonalizationPatch,
  toPersonalizationValues,
} from "./personalizationForm"

function edit(
  value: PersonalizationValues,
  index: number,
  patch: Partial<PersonalizationFieldValues>,
) {
  const current = value.fields[index]
  if (current) value.fields[index] = { ...current, ...patch }
}

const textField = {
  key: "engraving",
  label: { en: "Engraving", tr: "Kazıma" },
  type: "text",
  required: true,
  maxLength: 120,
  multiline: true,
  pattern: "^[A-Z]+$",
  customizesGoods: true,
}

const stored = {
  enabled: true,
  fields: [
    textField,
    { key: "size", type: "select", options: ["Small", "Large"], customizesGoods: true },
    { key: "photo", type: "image", maxBytes: 2048, mime: ["image/png"], customizesGoods: true },
    { key: "gift", type: "boolean", customizesGoods: false },
  ],
  surcharge: [{ when: "engraving", percent: 10 }],
}

describe("toPersonalizationValues", () => {
  it("reads localized labels and keeps the source field for later merging", () => {
    const value = toPersonalizationValues(stored, "tr")

    expect(value.enabled).toBe(true)
    expect(value.fields).toHaveLength(4)
    expect(value.fields[0]).toMatchObject({
      key: "engraving",
      label: "Kazıma",
      type: "text",
      required: true,
      maxLength: "120",
      multiline: true,
    })
    expect(value.fields[1]).toMatchObject({ type: "select", options: "Small, Large" })
    expect(value.fields[1]?.source).toBe(stored.fields[1])
  })

  it("treats disabled, missing and malformed definitions as off", () => {
    expect(toPersonalizationValues({ enabled: false })).toEqual({ enabled: false, fields: [] })
    expect(toPersonalizationValues(null)).toEqual({ enabled: false, fields: [] })
    expect(toPersonalizationValues({ enabled: true, fields: "nope" })).toEqual({
      enabled: false,
      fields: [],
    })
  })
})

describe("toPersonalizationPatch", () => {
  it("preserves server-only properties while applying edits", () => {
    const value = toPersonalizationValues(stored, "en")
    edit(value, 0, { multiline: false, maxLength: "300", label: "Engraving!" })
    edit(value, 1, { options: "Small, Medium, Large", required: true })
    edit(value, 2, { label: "Photo" })

    const patch = toPersonalizationPatch(value, stored, "en")
    const fields = patch.fields as Record<string, unknown>[]

    expect(patch.surcharge).toEqual(stored.surcharge)
    expect(fields[0]).toMatchObject({
      label: { en: "Engraving!", tr: "Kazıma" },
      maxLength: 300,
      multiline: false,
      pattern: "^[A-Z]+$",
      customizesGoods: true,
    })
    expect(fields[1]).toMatchObject({ options: ["Small", "Medium", "Large"], required: true })
    expect(fields[2]).toMatchObject({
      label: "Photo",
      maxBytes: 2048,
      mime: ["image/png"],
      customizesGoods: true,
    })
    expect(fields[3]).toMatchObject({ type: "boolean", customizesGoods: false })
  })

  it("clears the definition when disabled", () => {
    const value = toPersonalizationValues(stored, "en")
    value.enabled = false
    expect(toPersonalizationPatch(value, stored, "en")).toEqual({ enabled: false })
  })

  it("drops properties that do not belong to the chosen type", () => {
    const value = toPersonalizationValues(stored, "en")
    edit(value, 1, { type: "image" })

    const fields = toPersonalizationPatch(value, stored, "en").fields as Record<string, unknown>[]
    expect(fields[1]).not.toHaveProperty("options")
    expect(fields[1]).not.toHaveProperty("maxLength")
    expect(fields[1]).toMatchObject({ type: "image", customizesGoods: true })
  })
})

describe("personalizationChanged", () => {
  it("does not write a disabled definition over a missing one", () => {
    const off = { enabled: false, fields: [] }
    expect(personalizationChanged(off, null)).toBe(false)
    expect(personalizationChanged(off, { enabled: true, fields: [] })).toBe(true)
    expect(personalizationChanged({ ...off, enabled: true }, null)).toBe(true)
  })
})

describe("personalizationError", () => {
  const base = () => ({ enabled: true, fields: [{ ...emptyPersonalizationField() }] })

  it("accepts a valid definition", () => {
    const value = base()
    edit(value, 0, { key: "engraving", maxLength: "250" })
    expect(personalizationError(value)).toBeNull()
  })

  it("rejects bad keys, duplicates, empty selects and out-of-range lengths", () => {
    const invalidKey = base()
    edit(invalidKey, 0, { key: "Bad Key" })
    expect(personalizationError(invalidKey)).toMatch(/key must match/)

    const duplicate = base()
    edit(duplicate, 0, { key: "same" })
    duplicate.fields.push({ ...emptyPersonalizationField(), key: "same" })
    expect(personalizationError(duplicate)).toMatch(/unique/)

    const noOptions = base()
    edit(noOptions, 0, { key: "size", type: "select" })
    expect(personalizationError(noOptions)).toMatch(/at least one option/)

    const badLength = base()
    edit(badLength, 0, { key: "text", maxLength: "0" })
    expect(personalizationError(badLength)).toMatch(/max length/)
  })

  it("rejects an enabled definition without fields", () => {
    expect(personalizationError({ enabled: true, fields: [] })).toMatch(/at least one field/)
  })
})
