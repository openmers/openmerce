import { describe, expect, it } from "vitest"
import { categoryTag, priceListTag, productTag, SHELL } from "./tags"

describe("cache tags", () => {
  it("carry the public id in the documented format", () => {
    expect(productTag("prd_01")).toBe("product:prd_01")
    expect(categoryTag("cat_01")).toBe("category:cat_01")
    expect(priceListTag("pl_01")).toBe("pl:pl_01")
    expect(SHELL).toBe("shell")
  })

  it("trim surrounding whitespace", () => {
    expect(productTag("  prd_01 ")).toBe("product:prd_01")
  })

  it("reject an empty or unsafe id so one tag cannot become two", () => {
    expect(() => productTag("")).toThrow(RangeError)
    expect(() => categoryTag("cat 1")).toThrow(RangeError)
    expect(() => priceListTag("a,b")).toThrow(RangeError)
  })
})
