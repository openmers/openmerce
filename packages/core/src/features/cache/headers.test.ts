import { describe, expect, it } from "vitest"
import { cacheHeaders, PRIVATE_NO_STORE } from "./headers"
import { cachePolicy } from "./policy"

describe("cachePolicy", () => {
  it("the allow-list is explicit; cart, checkout and admin never match", () => {
    expect(cachePolicy("/api/cart/get")).toBeUndefined()
    expect(cachePolicy("/api/checkout/reserve")).toBeUndefined()
    expect(cachePolicy("/api/shop/account/me")).toBeUndefined()
    expect(cachePolicy("/api/admin/orders/list")).toBeUndefined()
    expect(cachePolicy("/health")).toBeDefined()
  })

  it("drops the /api prefix, a query string and trailing slashes", () => {
    expect(cachePolicy("/api/health")).toBe(cachePolicy("/health"))
    expect(cachePolicy("/api/health?x=1")).toBe(cachePolicy("/health"))
    expect(cachePolicy("/api/catalog/list/")).toBe(cachePolicy("/catalog/list"))
    expect(cachePolicy("/api/shop/catalog/list")).toBe(cachePolicy("/catalog/list"))
  })

  it("public catalog reads are allowed", () => {
    expect(cachePolicy("/api/catalog/list")).toBeDefined()
    expect(cachePolicy("/api/catalog/facets")).toBeDefined()
    expect(cachePolicy("/api/catalog/search")).toBeDefined()
    expect(cachePolicy("/api/catalog/product")).toBeDefined()
    expect(cachePolicy("/api/catalog/sitemap")).toBeDefined()
  })
})

describe("cacheHeaders", () => {
  it("an unlisted route is private, no-store and carries no tag", () => {
    expect(cacheHeaders(cachePolicy("/api/cart/get"), "chn|en|USD|")).toEqual({
      "Cache-Control": PRIVATE_NO_STORE,
    })
    expect(cacheHeaders(undefined, "chn|en|USD|")).toEqual({
      "Cache-Control": PRIVATE_NO_STORE,
    })
  })

  it("an allowed route with a resolved segment is publicly cacheable", () => {
    const headers = cacheHeaders(cachePolicy("/api/health"), "chn|en|USD|")
    expect(headers["Cache-Control"]).toBe("public, max-age=30, s-maxage=60")
    expect(headers["Cache-Tag"]).toBe("shell")
  })

  it("an empty segment is never shared (the cache key is unknown)", () => {
    expect(cacheHeaders(cachePolicy("/api/health"), "  ")).toEqual({
      "Cache-Control": PRIVATE_NO_STORE,
    })
  })

  it("tags come from the policy and the handler parameters", () => {
    const headers = cacheHeaders(cachePolicy("/api/catalog/product"), "chn|en|USD|", {
      product: "prd_1",
      category: "cat_2",
      priceLists: ["pl_1"],
    })
    expect(headers["Cache-Tag"]).toBe("product:prd_1,category:cat_2,pl:pl_1")
  })

  it("duplicate tags are written once and an untagged policy omits the header", () => {
    const product = cacheHeaders(cachePolicy("/api/catalog/product"), "s", { product: "prd_1" })
    expect(product["Cache-Tag"]).toBe("product:prd_1")
    const health = cacheHeaders(cachePolicy("/api/health"), "s")
    expect(health["Cache-Tag"]).toBe("shell")
  })

  it("tags an empty listing with the catalog tag so a first product evicts it", () => {
    expect(cacheHeaders(cachePolicy("/api/catalog/list"), "s")["Cache-Tag"]).toBe("catalog")
    expect(cacheHeaders(cachePolicy("/api/catalog/product"), "s")["Cache-Tag"]).toBeUndefined()
  })

  it("tags each product public id a catalog page returns, deduplicated", () => {
    const headers = cacheHeaders(cachePolicy("/api/catalog/list"), "s", {
      products: ["prd_1", "prd_2", "prd_1", "  "],
    })
    expect(headers["Cache-Tag"]).toBe("catalog,product:prd_1,product:prd_2")
  })

  it("refuses to share a page with more distinct products than the tag budget", () => {
    const allowed = Array.from({ length: 200 }, (_, i) => `prd_${i}`)
    expect(
      cacheHeaders(cachePolicy("/api/catalog/list"), "s", { products: allowed })["Cache-Control"],
    ).toMatch(/^public,/)
    const tooMany = [...allowed, "prd_200"]
    expect(cacheHeaders(cachePolicy("/api/catalog/list"), "s", { products: tooMany })).toEqual({
      "Cache-Control": PRIVATE_NO_STORE,
    })
  })
})
