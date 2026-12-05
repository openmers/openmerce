import { describe, expect, it } from "vitest"
import { type DataTableUrlState, parseTableState, serializeTableState } from "./url-state"

const empty: DataTableUrlState = { filters: {}, sort: null, search: "", cursor: null }

describe("DataTable URL state", () => {
  it("round-trips filters, sort, search and cursor", () => {
    const state: DataTableUrlState = {
      filters: {
        status: "active",
        tags: ["new", "sale"],
        stock: 0,
        discounted: true,
        created: { $gte: "2026-01-01", $lte: "2026-12-31" },
      },
      sort: { id: "createdAt", desc: true },
      search: "red shoe / 42%",
      cursor: "cur_abc+/=",
    }
    const params = serializeTableState(state)
    expect(parseTableState(params)).toEqual(state)
  })

  it("writes an ascending sort without the desc flag", () => {
    const params = serializeTableState({ ...empty, sort: { id: "name", desc: false } })
    expect(params.get("sort")).toBe("name")
    expect(params.has("sortDesc")).toBe(false)
    expect(parseTableState(params).sort).toEqual({ id: "name", desc: false })
  })

  it("serializes empty state to no params and parses it back", () => {
    const params = serializeTableState(empty)
    expect([...params]).toEqual([])
    expect(parseTableState(params)).toEqual(empty)
  })

  it("ignores unknown keys", () => {
    const params = new URLSearchParams("utm=ads&q=shoe&page=3&filter.status=%22active%22")
    expect(parseTableState(params)).toEqual({
      ...empty,
      search: "shoe",
      filters: { status: "active" },
    })
  })

  it("ignores a malformed or empty sort", () => {
    expect(parseTableState(new URLSearchParams("sort=")).sort).toBeNull()
    expect(parseTableState(new URLSearchParams("sortDesc=1")).sort).toBeNull()
    expect(parseTableState(new URLSearchParams("sort=price")).sort).toEqual({
      id: "price",
      desc: false,
    })
  })

  it("ignores malformed filter values and empty filter ids", () => {
    const params = new URLSearchParams("filter.status=active&filter.=1&filter.ok=%5B1%2C2%5D")
    expect(parseTableState(params).filters).toEqual({ ok: [1, 2] })
  })

  it("keeps values with spaces, slashes and unicode intact", () => {
    const state = { ...empty, search: "Ayşe & co / 100%" }
    expect(parseTableState(serializeTableState(state)).search).toBe(state.search)
  })
})
