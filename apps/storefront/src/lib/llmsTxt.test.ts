import { describe, expect, it } from "vitest"
import { buildLlmsTxt, LLMS_PAGE_LIMIT, loadLlmsTxt } from "./llmsTxt"

const channel = { code: "main", defaultLang: "en", langs: ["en", "tr"] }

describe("llms.txt", () => {
  it("starts with the channel host and a public summary", () => {
    const body = buildLlmsTxt({
      origin: "https://shop.test",
      host: "shop.test",
      channel,
      products: [{ slug: "desk-lamp" }],
      collections: [{ slug: "sale" }],
      pages: [{ slug: "privacy" }],
    })
    expect(body.startsWith("# shop.test\n")).toBe(true)
    expect(body).toContain("> Public catalog and storefront information for shop.test.")
    expect(body).toContain("Language: en. Available languages: en, tr.")
  })

  it("links products, collections and pages from sitemap slugs", () => {
    const body = buildLlmsTxt({
      origin: "https://shop.test",
      host: "shop.test",
      channel,
      products: [{ slug: "desk-lamp" }],
      collections: [{ slug: "sale" }],
      pages: [{ slug: "privacy" }],
    })
    expect(body).toContain("- [desk-lamp](https://shop.test/products/desk-lamp)")
    expect(body).toContain("- [sale](https://shop.test/collections/sale)")
    expect(body).toContain("- [privacy](https://shop.test/pages/privacy)")
    expect(body).toContain("## Pages and policies")
    expect(body).toContain("- [Sitemap](https://shop.test/sitemap.xml)")
    expect(body).toContain("- [Product feed](https://shop.test/feed.xml)")
  })

  it("uses the default language for localized storefront paths", () => {
    const body = buildLlmsTxt({
      origin: "https://shop.test",
      host: "shop.test",
      channel: { code: "tr", defaultLang: "tr", langs: ["tr", "en"] },
      products: [{ slug: "masa-lambasi" }],
      collections: [],
      pages: [],
    })
    expect(body).toContain("- [masa-lambasi](https://shop.test/urunler/masa-lambasi)")
    expect(body).toContain("Language: tr. Available languages: tr, en.")
  })

  it("omits empty catalog sections", () => {
    const body = buildLlmsTxt({
      origin: "https://shop.test",
      host: "shop.test",
      channel,
      products: [{ slug: "" }],
      collections: [],
      pages: [],
    })
    expect(body).not.toContain("## Products")
    expect(body).not.toContain("## Collections")
    expect(body).not.toContain("## Pages and policies")
    expect(body).toContain("## Full catalog")
  })

  it("escapes untrusted slug text in labels and link destinations", () => {
    const body = buildLlmsTxt({
      origin: "https://shop.test",
      host: "shop.test",
      channel,
      products: [{ slug: "bad](https://evil.test) [x" }],
      collections: [],
      pages: [],
    })
    // The label keeps literal brackets as escaped text, so the slug cannot open a Markdown link.
    expect(body).toContain("- [bad\\](https://evil.test) \\[x](")
    // Parentheses are percent-encoded in the destination, so the injected URL stays part of the path.
    const line = body.split("\n").find((value) => value.startsWith("- [bad")) ?? ""
    expect(line).toContain("%28https%3A%2F%2Fevil.test%29")
    expect(line.endsWith("%20%5Bx)")).toBe(true)
  })

  it("fetches one bounded sitemap page per type in the default language", async () => {
    const calls: { type: string; lang: string; limit?: number }[] = []
    const api = {
      catalog: {
        async sitemap(input: {
          type: "products" | "collections" | "pages"
          lang: string
          limit?: number
        }) {
          calls.push(input)
          return { items: [{ slug: input.type }], nextCursor: null }
        },
      },
    }
    const body = await loadLlmsTxt(api, channel, "https://shop.test", "shop.test")
    expect(calls).toEqual([
      { type: "products", lang: "en", limit: LLMS_PAGE_LIMIT },
      { type: "collections", lang: "en", limit: LLMS_PAGE_LIMIT },
      { type: "pages", lang: "en", limit: LLMS_PAGE_LIMIT },
    ])
    expect(body).toContain("- [products](https://shop.test/products/products)")
    expect(body).toContain("- [collections](https://shop.test/collections/collections)")
    expect(body).toContain("- [pages](https://shop.test/pages/pages)")
  })
})
