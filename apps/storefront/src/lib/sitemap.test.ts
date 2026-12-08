import { describe, expect, it } from "vitest"
import { buildSitemapIndex, buildUrlset, itemUrl, itemUrls, pageExtras, xmlEscape } from "./sitemap"

const origin = "https://shop.test"
const defaultLang = "tr"

describe("sitemap XML", () => {
  it("escapes markup in loc and attribute values", () => {
    expect(xmlEscape(`a & b < c > d "e" 'f'`)).toBe(
      "a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;",
    )
    const xml = buildUrlset(
      [
        {
          loc: `${origin}/urunler/a%20b?x=1&y=2`,
          alternates: [{ lang: "tr", href: `${origin}/urunler/a%20b?x=1&y=2` }],
        },
      ],
      defaultLang,
    )
    expect(xml).toContain("<loc>https://shop.test/urunler/a%20b?x=1&amp;y=2</loc>")
  })

  it("emits lastmod, one link per language and x-default from the default language", () => {
    const xml = buildUrlset(
      [
        {
          loc: `${origin}/urunler/lamba`,
          lastmod: 1_700_000_000_000,
          alternates: [
            { lang: "tr", href: `${origin}/urunler/lamba` },
            { lang: "en", href: `${origin}/en/products/lamp` },
          ],
        },
      ],
      defaultLang,
    )
    expect(xml).toContain("<lastmod>2023-11-14T22:13:20.000Z</lastmod>")
    expect(xml).toContain('hreflang="tr" href="https://shop.test/urunler/lamba"')
    expect(xml).toContain('hreflang="en" href="https://shop.test/en/products/lamp"')
    expect(xml).toContain('hreflang="x-default" href="https://shop.test/urunler/lamba"')
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"')
  })

  it("omits x-default when there is no default-language alternate", () => {
    const xml = buildUrlset(
      [
        {
          loc: `${origin}/en/products/x`,
          alternates: [{ lang: "en", href: `${origin}/en/products/x` }],
        },
      ],
      defaultLang,
    )
    expect(xml).not.toContain("x-default")
  })

  it("builds the sitemap index", () => {
    const xml = buildSitemapIndex([
      { loc: `${origin}/sitemap-products-tr-1.xml`, lastmod: 0 },
      { loc: `${origin}/sitemap-pages-tr-1.xml` },
    ])
    expect(xml).toContain("<sitemapindex")
    expect(xml).toContain("<loc>https://shop.test/sitemap-products-tr-1.xml</loc>")
    expect(xml).toContain("<loc>https://shop.test/sitemap-pages-tr-1.xml</loc>")
    expect(xml).not.toContain("<urlset")
  })

  it("builds localized, encoded absolute item URLs with alternates", () => {
    expect(
      itemUrl({ type: "products", lang: "tr", slug: "masa lambası", origin, defaultLang }),
    ).toBe(`${origin}/urunler/masa%20lambas%C4%B1`)
    const urls = itemUrls({
      type: "posts",
      lang: "tr",
      origin,
      defaultLang,
      items: [
        {
          slug: "haber",
          lastmod: 5,
          alternates: [
            { lang: "tr", slug: "haber" },
            { lang: "en", slug: "news" },
          ],
        },
      ],
    })
    expect(urls[0]?.loc).toBe(`${origin}/blog/haber`)
    expect(urls[0]?.alternates).toEqual([
      { lang: "tr", href: `${origin}/blog/haber` },
      { lang: "en", href: `${origin}/en/blog/news` },
    ])
  })

  it("adds the current language home and blog for the pages chunk", () => {
    const extras = pageExtras({ lang: "tr", origin, defaultLang, langs: ["tr", "en"] })
    expect(extras.map((entry) => entry.loc)).toEqual([`${origin}/`, `${origin}/blog`])
    expect(extras[1]?.alternates).toEqual([
      { lang: "tr", href: `${origin}/blog` },
      { lang: "en", href: `${origin}/en/blog` },
    ])
  })
})
