import { describe, expect, it, vi } from "vitest"
import {
  handleSearchPage,
  resolveSearchLang,
  searchPath,
  searchQuery,
  searchResultsPath,
} from "./searchPage"

const api = vi.hoisted(() => ({
  catalog: {
    search: vi.fn(async () => ({ items: [], nextCursor: null })),
    facets: vi.fn(async () => ({ items: [] })),
  },
}))

vi.mock("./api", () => ({
  createShopApi: () => api,
  getChannelInfo: async () => ({ defaultLang: "en", langs: ["en"] }),
}))

const INFO = { defaultLang: "en", langs: ["en", "tr", "de"] }

describe("search page paths", () => {
  it("keeps the word search and moves only the language prefix", () => {
    expect(searchPath("en", "en")).toBe("/search")
    expect(searchPath("TR", "en")).toBe("/TR/search")
  })

  it("carries the query and cursor, and drops empty parts", () => {
    expect(searchResultsPath("en", "en", "red lamp")).toBe("/search?q=red+lamp")
    expect(searchResultsPath("tr", "en", "lamba", "abc")).toBe("/tr/search?q=lamba&page=abc")
    expect(searchResultsPath("en", "en", "")).toBe("/search")
  })

  it("resolves the language prefix like the other pages", () => {
    expect(resolveSearchLang(undefined, INFO)).toEqual({ lang: "en" })
    expect(resolveSearchLang("TR", INFO)).toEqual({ lang: "tr" })
    expect(resolveSearchLang("en", INFO)).toEqual({ redirect: true })
    expect(resolveSearchLang("xx", INFO)).toBeNull()
  })
})

describe("search query", () => {
  it("trims and caps the term", () => {
    expect(searchQuery(new URL("https://shop.test/search?q=%20lamp%20"))).toBe("lamp")
    expect(searchQuery(new URL("https://shop.test/search"))).toBe("")
    expect(searchQuery(new URL(`https://shop.test/search?q=${"a".repeat(300)}`))).toHaveLength(200)
  })
})

describe("search cursor", () => {
  async function cursorFor(page: string): Promise<unknown> {
    api.catalog.search.mockClear()
    const url = new URL(`https://shop.test/search?q=lamp&page=${page}`)
    await handleSearchPage({ url, params: {}, response: { status: 200, headers: new Headers() } })
    return (api.catalog.search.mock.calls[0] as unknown[] | undefined)?.[0]
  }

  it("passes a valid cursor and falls back to the first page for a malformed one", async () => {
    expect(await cursorFor("abc")).toMatchObject({ cursor: "abc" })
    expect(await cursorFor("%20")).toMatchObject({ cursor: undefined })
    expect(await cursorFor("x".repeat(513))).toMatchObject({ cursor: undefined })
  })
})
