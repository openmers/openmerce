import { describe, expect, it } from "vitest"
import {
  buildProductFeed,
  formatPrice,
  type ProductFeedItem,
  type ProductFeedOptions,
} from "./productFeed"

const options: ProductFeedOptions = {
  origin: "https://shop.test",
  lang: "tr",
  defaultLang: "tr",
  title: "Feed & more",
  description: "Products <all>",
}

function item(overrides: Partial<ProductFeedItem> = {}): ProductFeedItem {
  return {
    slug: "masa lambası",
    sku: "SKU-1",
    product: "prd_1",
    name: "Masa Lambası",
    imageUrl: "https://cdn.test/lamp.jpg",
    priceMin: 1234,
    currency: "TRY",
    stockBucket: "in_stock",
    ...overrides,
  }
}

describe("formatPrice", () => {
  it("uses the currency's real exponent", () => {
    expect(formatPrice(1234, "TRY")).toBe("12.34 TRY")
    expect(formatPrice(1234, "JPY")).toBe("1234 JPY")
    expect(formatPrice(1234, "KWD")).toBe("1.234 KWD")
  })
})

describe("buildProductFeed", () => {
  it("emits an RSS 2.0 channel with the Google Merchant namespace", () => {
    const xml = buildProductFeed([item()], options)
    expect(xml).toContain('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">')
    expect(xml).toContain("<title>Feed &amp; more</title>")
    expect(xml).toContain("<description>Products &lt;all&gt;</description>")
    expect(xml).toContain("<g:condition>new</g:condition>")
    expect(xml).toContain("<g:price>12.34 TRY</g:price>")
  })

  it("escapes text and strips invalid XML control characters", () => {
    const xml = buildProductFeed([item({ name: `A & B < C > "D" 'E'\u0001\u0000` })], options)
    expect(xml).toContain("<g:title>A &amp; B &lt; C &gt; &quot;D&quot; &apos;E&apos;</g:title>")
    expect(xml).not.toContain("\u0001")
    expect(xml).not.toContain("\u0000")
  })

  it("builds absolute links and image URLs", () => {
    const xml = buildProductFeed([item({ imageUrl: "/media/lamp.jpg" })], options)
    expect(xml).toContain("<g:link>https://shop.test/urunler/masa%20lambas%C4%B1</g:link>")
    expect(xml).toContain("<g:image_link>https://shop.test/media/lamp.jpg</g:image_link>")
  })

  it("omits the image when the card has none", () => {
    const xml = buildProductFeed([item({ imageUrl: null })], options)
    expect(xml).not.toContain("<g:image_link>")
  })

  it("maps the stock bucket to availability", () => {
    expect(buildProductFeed([item({ stockBucket: "out" })], options)).toContain(
      "<g:availability>out_of_stock</g:availability>",
    )
    expect(buildProductFeed([item({ stockBucket: "low" })], options)).toContain(
      "<g:availability>in_stock</g:availability>",
    )
  })

  it("skips items without a price or without a link", () => {
    const xml = buildProductFeed(
      [
        item({ sku: "KEEP" }),
        item({ sku: "NO-PRICE", priceMin: null }),
        item({ sku: "NO-SLUG", slug: "" }),
      ],
      options,
    )
    expect(xml.match(/<item>/g)).toHaveLength(1)
    expect(xml).toContain("<g:id>KEEP</g:id>")
    expect(xml).not.toContain("NO-PRICE")
    expect(xml).not.toContain("NO-SLUG")
  })

  it("falls back to the public product id when the sku is empty", () => {
    const xml = buildProductFeed([item({ sku: "", product: "prd_9" })], options)
    expect(xml).toContain("<g:id>prd_9</g:id>")
  })
})
