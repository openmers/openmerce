import { describe, expect, it } from "vitest"
import {
  catalogFilterQuery,
  emptyCatalogFilters,
  facetLabel,
  filteredRobots,
  groupFacets,
  hasCatalogFilters,
  parseCatalogFilters,
  parseFacets,
  parseSort,
  withCatalogFilters,
} from "./catalogFilters"

describe("catalog filter parsing", () => {
  it("keeps valid facet refs and drops unknown or malformed ones", () => {
    const params = new URLSearchParams([
      ["facet", "color:red"],
      ["facet", "../escape"],
      ["facet", "color:red"],
      ["facet", "size:xl"],
      ["facet", "no-colon"],
      ["sort", "bogus"],
      ["page", "abc"],
    ])
    expect(parseCatalogFilters(params)).toEqual({
      facets: ["color:red", "size:xl"],
      sort: null,
    })
  })

  it("accepts only known non-default sorts", () => {
    expect(parseSort("name")).toBe("name")
    expect(parseSort("newest")).toBe("newest")
    expect(parseSort("price")).toBe("price")
    expect(parseSort("default")).toBeNull()
    expect(parseSort("rank")).toBeNull()
    expect(parseSort(null)).toBeNull()
  })

  it("deduplicates and caps facet refs at the API maximum", () => {
    const many = Array.from({ length: 15 }, (_, index) => `f:${index}`)
    const parsed = parseFacets([...many, "f:0"])
    expect(parsed).toHaveLength(10)
    expect(new Set(parsed).size).toBe(10)
    expect(parseFacets(["  color:red  "])).toEqual(["color:red"])
  })

  it("reports whether a request is filtered or sorted", () => {
    expect(hasCatalogFilters(emptyCatalogFilters())).toBe(false)
    expect(hasCatalogFilters({ facets: ["color:red"], sort: null })).toBe(true)
    expect(hasCatalogFilters({ facets: [], sort: "price" })).toBe(true)
  })
})

describe("catalog filter URLs", () => {
  it("builds a filter query and includes the cursor only when given", () => {
    const filters = { facets: ["color:red", "size:xl"], sort: "price" as const }
    expect(catalogFilterQuery(filters)).toBe("facet=color%3Ared&facet=size%3Axl&sort=price")
    expect(catalogFilterQuery(filters, "abc")).toContain("page=abc")
  })

  it("merges filters into an existing query and replaces old ones", () => {
    const filters = { facets: ["color:red"], sort: "name" as const }
    expect(withCatalogFilters("/search?q=lamp", filters)).toBe(
      "/search?q=lamp&facet=color%3Ared&sort=name",
    )
  })

  it("drops the cursor and old filter values when rebuilding a path", () => {
    const filters = { facets: ["color:blue"], sort: null }
    expect(
      withCatalogFilters("/collections/x?facet=color%3Ared&sort=price&page=old", filters),
    ).toBe("/collections/x?facet=color%3Ablue")
  })

  it("returns the bare path when there is nothing to add", () => {
    expect(withCatalogFilters("/collections/x", emptyCatalogFilters())).toBe("/collections/x")
  })

  it("adds noindex only for filtered or sorted views", () => {
    expect(filteredRobots("index,follow", emptyCatalogFilters())).toBe("index,follow")
    expect(filteredRobots(null, emptyCatalogFilters())).toBeNull()
    expect(filteredRobots("index,follow", { facets: [], sort: "name" })).toBe("noindex,follow")
    expect(filteredRobots(null, { facets: ["color:red"], sort: null })).toBe("noindex,follow")
  })
})

describe("facet grouping", () => {
  it("groups values, humanizes labels and marks the selected ones", () => {
    const groups = groupFacets(
      [
        { facet: "color", value: "red", count: 3 },
        { facet: "color", value: "light-blue", count: 1 },
        { facet: "size", value: "xl", count: 2 },
      ],
      ["color:red"],
    )
    expect(groups.map((group) => group.code)).toEqual(["color", "size"])
    const color = groups[0]
    expect(color?.label).toBe("Color")
    expect(color?.options.map((option) => [option.value, option.label, option.checked])).toEqual([
      ["light-blue", "Light blue", false],
      ["red", "Red", true],
    ])
  })

  it("keeps a selected value visible with a zero count when the API omits it", () => {
    const groups = groupFacets([], ["color:green"])
    expect(groups).toEqual([
      {
        code: "color",
        label: "Color",
        options: [{ ref: "color:green", value: "green", label: "Green", count: 0, checked: true }],
      },
    ])
  })

  it("ignores malformed count rows", () => {
    const groups = groupFacets(
      [
        { facet: "bad facet", value: "x", count: 1 },
        { facet: "color", value: "red", count: -2 },
      ],
      [],
    )
    expect(groups).toHaveLength(1)
    expect(groups[0]?.options[0]?.count).toBe(0)
  })

  it("labels codes without changing already plain words", () => {
    expect(facetLabel("color")).toBe("Color")
    expect(facetLabel("light-blue")).toBe("Light blue")
    expect(facetLabel("xl")).toBe("Xl")
  })
})
