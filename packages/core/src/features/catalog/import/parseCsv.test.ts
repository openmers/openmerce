import { describe, expect, it } from "vitest"
import { parseProductCsv } from "./parseCsv"

const HEADER = "sku,name,taxCategoryCode"

describe("parseProductCsv", () => {
  it("reads quoted commas, escaped quotes and newlines inside a field", () => {
    const csv = [
      `${HEADER},description`,
      'A-1,"Mug, large","standard","Line one',
      'Line two with a ""quote"""',
    ].join("\n")
    const result = parseProductCsv(csv, "en")
    expect(result.errors).toEqual([])
    expect(result.dataRows).toBe(1)
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]?.input.translations[0]).toMatchObject({
      lang: "en",
      name: "Mug, large",
      description: 'Line one\nLine two with a "quote"',
    })
  })

  it("keeps the physical start line of a record after multiline fields", () => {
    const csv = [`${HEADER},description`, 'A-1,Alpha,standard,"one', 'two"', "B-2,Bravo"].join("\n")
    const result = parseProductCsv(csv, "en")
    expect(result.entries.map((entry) => [entry.line, entry.input.variants[0]?.sku])).toEqual([
      [2, "A-1"],
    ])
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toMatchObject({ line: 4 })
    expect(result.errors[0]?.message).toContain("expected 4 columns")
  })

  it("reports a missing required field on its own line", () => {
    const csv = [`${HEADER}`, "A-1,Alpha,standard", "B-2,,standard"].join("\n")
    const result = parseProductCsv(csv, "en")
    expect(result.dataRows).toBe(2)
    expect(result.entries).toHaveLength(1)
    expect(result.errors).toEqual([{ line: 3, message: "missing required field(s): name" }])
  })

  it("handles CRLF and a BOM", () => {
    const csv = `\uFEFF${HEADER}\r\nA-1,Alpha,standard\r\n`
    const result = parseProductCsv(csv, "tr")
    expect(result.errors).toEqual([])
    expect(result.entries[0]?.input.translations[0]?.lang).toBe("tr")
  })

  it("rejects unknown and duplicate header columns", () => {
    expect(
      parseProductCsv("sku,name,taxCategoryCode,colour\nA,B,standard,red", "en").errors,
    ).toEqual([{ line: 1, message: "unknown or duplicate column(s): colour" }])
    expect(parseProductCsv("sku,sku,name,taxCategoryCode", "en").errors).toEqual([
      { line: 1, message: "unknown or duplicate column(s): sku" },
    ])
  })

  it("rejects a header missing required columns", () => {
    expect(parseProductCsv("sku,name\nA,Alpha", "en").errors).toEqual([
      { line: 1, message: "missing required column(s): taxcategorycode" },
    ])
  })

  it("parses facet values and rejects a malformed pair", () => {
    const csv = [
      `${HEADER},facetValues`,
      "A-1,Alpha,standard,brand:acme|size:large",
      "B-2,Bravo,standard,brand",
    ].join("\n")
    const result = parseProductCsv(csv, "en")
    expect(result.entries[0]?.input.facetValues).toEqual([
      { facetCode: "brand", code: "acme" },
      { facetCode: "size", code: "large" },
    ])
    expect(result.errors[0]?.line).toBe(3)
    expect(result.errors[0]?.message).toContain("facetCode:code")
  })

  it("parses the optional status column and rejects an unknown value on its line", () => {
    const csv = [
      `${HEADER},status`,
      "A-1,Alpha,standard,active",
      "B-2,Bravo,standard,live",
      "C-3,Charlie,standard,",
    ].join("\n")
    const result = parseProductCsv(csv, "en")
    expect(
      result.entries.map((entry) => [entry.input.variants[0]?.sku, entry.input.status]),
    ).toEqual([
      ["A-1", "active"],
      ["C-3", undefined],
    ])
    expect(result.errors).toEqual([
      { line: 3, message: 'status must be draft, active or archived, got "live"' },
    ])
  })

  it("leaves status unset when the column is missing", () => {
    const result = parseProductCsv(`${HEADER}\nA-1,Alpha,standard`, "en")
    expect(result.errors).toEqual([])
    expect(result.entries[0]?.input.status).toBeUndefined()
  })

  it("reports an unterminated quoted field with its start line", () => {
    const result = parseProductCsv(`${HEADER}\nA-1,"Alpha,standard`, "en")
    expect(result.entries).toEqual([])
    expect(result.errors).toEqual([{ line: 2, message: "unterminated quoted field" }])
  })

  it("requires a header row", () => {
    expect(parseProductCsv("\n\n", "en")).toEqual({
      entries: [],
      errors: [{ line: 1, message: "header row is required" }],
      dataRows: 0,
    })
  })
})
