import { describe, expect, it } from "vitest"
import { z } from "zod"
import { stripUnknown, validateCustomFields } from "./customFields"

const defs = { points: z.number().int().min(0), tier: z.string() }

describe("validateCustomFields", () => {
  it("accepts valid values", () => {
    expect(validateCustomFields(defs, { points: 3 })).toEqual({ ok: true, value: { points: 3 } })
  })

  it("rejects unknown and invalid keys, including prototype names", () => {
    const result = validateCustomFields(defs, { points: -1, ghost: 1, constructor: 1 })
    expect(result.ok).toBe(false)
    if (!result.ok)
      expect(Object.keys(result.errors).sort()).toEqual(["constructor", "ghost", "points"])
  })
})

describe("stripUnknown", () => {
  it("hides stored keys without a definition", () => {
    expect(stripUnknown(defs, { points: 1, old: 2 })).toEqual({ points: 1 })
  })
})
