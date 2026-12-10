import { describe, expect, it } from "vitest"
import { z } from "zod"
import { fromQuery } from "./shopRoute"

const shape = z.object({
  facets: z.array(z.string()).optional(),
  limit: z.number().int().optional(),
  q: z.string().optional(),
  all: z.boolean().default(false),
}).shape

describe("fromQuery", () => {
  it("collects bracket and repeated keys into array fields", () => {
    expect(fromQuery({ "facets[]": "a" }, shape)).toEqual({ facets: ["a"] })
    expect(fromQuery({ "facets[0]": "a", "facets[1]": "b" }, shape)).toEqual({ facets: ["a", "b"] })
    expect(fromQuery({ facets: ["a", "b"] }, shape)).toEqual({ facets: ["a", "b"] })
    expect(fromQuery({ facets: "a" }, shape)).toEqual({ facets: ["a"] })
  })

  it("coerces numbers and booleans by field type only", () => {
    expect(fromQuery({ limit: "2", q: "12", all: "true" }, shape)).toEqual({
      limit: 2,
      q: "12",
      all: true,
    })
    // Not numeric: left as a string so the schema reports the field.
    expect(fromQuery({ limit: "2x" }, shape)).toEqual({ limit: "2x" })
  })
})
