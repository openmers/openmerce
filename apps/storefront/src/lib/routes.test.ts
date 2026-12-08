import { describe, expect, it } from "vitest"
import { buildPath, parsePath } from "./routes"

const trDefault = { defaultLang: "tr", langs: ["tr", "en"] }

describe("parsePath", () => {
  it("parses home with and without a language prefix", () => {
    expect(parsePath("/", trDefault)).toEqual({ lang: "tr" })
    expect(parsePath("/en", trDefault)).toEqual({ lang: "en" })
    expect(parsePath("/en/", trDefault)).toEqual({ lang: "en" })
  })

  it("redirects the default-language prefix to the prefix-less URL", () => {
    expect(parsePath("/tr", trDefault)).toEqual({ redirect: "/" })
    expect(parsePath("/tr/urunler/red-shirt", trDefault)).toEqual({
      redirect: "/urunler/red-shirt",
    })
  })

  it("parses a localized product section and decodes the slug", () => {
    expect(parsePath("/urunler/kirmizi%20tisort", trDefault)).toEqual({
      lang: "tr",
      section: "products",
      slug: "kirmizi tisort",
    })
    expect(parsePath("/en/products/red-shirt", trDefault)).toEqual({
      lang: "en",
      section: "products",
      slug: "red-shirt",
    })
  })

  it("parses a localized collection section and decodes the slug", () => {
    expect(parsePath("/koleksiyonlar/yaz", trDefault)).toEqual({
      lang: "tr",
      section: "collections",
      slug: "yaz",
    })
    expect(parsePath("/en/collections/summer%20sale", trDefault)).toEqual({
      lang: "en",
      section: "collections",
      slug: "summer sale",
    })
  })

  it("parses a localized page section and decodes the slug", () => {
    expect(parsePath("/sayfalar/hakkinda", trDefault)).toEqual({
      lang: "tr",
      section: "pages",
      slug: "hakkinda",
    })
    expect(parsePath("/en/pages/about%20us", trDefault)).toEqual({
      lang: "en",
      section: "pages",
      slug: "about us",
    })
  })

  it("parses blog index, post and localized tag listings", () => {
    expect(parsePath("/blog", trDefault)).toEqual({ lang: "tr", section: "blog" })
    expect(parsePath("/en/blog", trDefault)).toEqual({ lang: "en", section: "blog" })
    expect(parsePath("/blog/hello", trDefault)).toEqual({
      lang: "tr",
      section: "blog",
      slug: "hello",
    })
    expect(parsePath("/blog/etiket/haber", trDefault)).toEqual({
      lang: "tr",
      section: "blog",
      tag: "haber",
    })
    expect(parsePath("/en/blog/tag/news", trDefault)).toEqual({
      lang: "en",
      section: "blog",
      tag: "news",
    })
    // A wrong-language tag word redirects to the localized path.
    expect(parsePath("/blog/tag/news", trDefault)).toEqual({ redirect: "/blog/etiket/news" })
    expect(parsePath("/en/blog/etiket/news", trDefault)).toEqual({
      redirect: "/en/blog/tag/news",
    })
  })

  it("redirects a wrong-language section name to the localized path", () => {
    expect(parsePath("/en/urunler/x", trDefault)).toEqual({
      redirect: "/en/products/x",
    })
    expect(parsePath("/products/x", trDefault)).toEqual({
      redirect: "/urunler/x",
    })
    expect(parsePath("/en/koleksiyonlar/x", trDefault)).toEqual({
      redirect: "/en/collections/x",
    })
    expect(parsePath("/collections/x", trDefault)).toEqual({
      redirect: "/koleksiyonlar/x",
    })
  })

  it("returns null for a language not offered by the channel and unknown sections", () => {
    expect(parsePath("/de/produkte/x", trDefault)).toBeNull()
    expect(parsePath("/nope/x", trDefault)).toBeNull()
  })

  it("decodes Turkish and CJK slugs", () => {
    expect(parsePath("/urunler/%C3%A7ay%20barda%C4%9F%C4%B1", trDefault)).toEqual({
      lang: "tr",
      section: "products",
      slug: "çay bardağı",
    })
    expect(parsePath("/en/products/%E7%8C%AB", trDefault)).toEqual({
      lang: "en",
      section: "products",
      slug: "猫",
    })
  })

  it("uses English section names for an unknown channel language", () => {
    const pt = { defaultLang: "pt", langs: ["pt"] }
    expect(parsePath("/products/x", pt)).toEqual({ lang: "pt", section: "products", slug: "x" })
  })
})

describe("buildPath", () => {
  it("omits the default-language prefix and encodes the slug", () => {
    expect(buildPath({ lang: "tr" }, "tr")).toBe("/")
    expect(buildPath({ lang: "tr", section: "products", slug: "çay bardağı" }, "tr")).toBe(
      "/urunler/%C3%A7ay%20barda%C4%9F%C4%B1",
    )
  })

  it("adds a prefix for a secondary language and localizes the section", () => {
    expect(buildPath({ lang: "en" }, "tr")).toBe("/en")
    expect(buildPath({ lang: "en", section: "products", slug: "red shirt" }, "tr")).toBe(
      "/en/products/red%20shirt",
    )
  })

  it("builds and round-trips a page path", () => {
    expect(buildPath({ lang: "tr", section: "pages", slug: "hakkinda" }, "tr")).toBe(
      "/sayfalar/hakkinda",
    )
    const path = buildPath({ lang: "en", section: "pages", slug: "about us" }, "tr")
    expect(path).toBe("/en/pages/about%20us")
    expect(parsePath(path, trDefault)).toEqual({
      lang: "en",
      section: "pages",
      slug: "about us",
    })
  })

  it("builds blog and localized tag paths", () => {
    expect(buildPath({ lang: "tr", section: "blog" }, "tr")).toBe("/blog")
    expect(buildPath({ lang: "en", section: "blog", slug: "hello" }, "tr")).toBe("/en/blog/hello")
    expect(buildPath({ lang: "tr", section: "blog", tag: "haber" }, "tr")).toBe(
      "/blog/etiket/haber",
    )
    const path = buildPath({ lang: "en", section: "blog", tag: "haber" }, "tr")
    expect(path).toBe("/en/blog/tag/haber")
    expect(parsePath(path, trDefault)).toEqual({ lang: "en", section: "blog", tag: "haber" })
  })

  it("round-trips through parsePath", () => {
    const path = buildPath({ lang: "en", section: "products", slug: "çay 猫" }, "tr")
    expect(parsePath(path, trDefault)).toEqual({ lang: "en", section: "products", slug: "çay 猫" })
  })

  it("builds and round-trips a collection path", () => {
    expect(buildPath({ lang: "tr", section: "collections", slug: "yaz" }, "tr")).toBe(
      "/koleksiyonlar/yaz",
    )
    const path = buildPath({ lang: "en", section: "collections", slug: "summer sale" }, "tr")
    expect(path).toBe("/en/collections/summer%20sale")
    expect(parsePath(path, trDefault)).toEqual({
      lang: "en",
      section: "collections",
      slug: "summer sale",
    })
  })
})
