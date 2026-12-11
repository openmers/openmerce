import { describe, expect, it } from "vitest"
import { priceText, toCard, toProduct } from "./present"

const card = {
  product: "p_1",
  slug: "red shirt",
  name: "Red shirt",
  sku: "RS",
  thumb: null,
  priceMin: 1999,
  priceMax: 1999,
  currency: "USD",
  stockBucket: "in_stock" as const,
  leadTimeDays: null,
}

describe("priceText", () => {
  it("formats minor units with the currency's digits", () => {
    expect(priceText(1999, 1999, "USD")).toBe("$19.99")
    expect(priceText(500, null, "JPY")).toBe("¥500")
  })

  it("prefixes a range with From and falls back when there is no price", () => {
    expect(priceText(1000, 2500, "USD")).toBe("From $10.00")
    expect(priceText(null, null, "USD")).toBe("Price on request")
  })
})

describe("toCard", () => {
  it("builds an encoded product link and no image when the thumb is missing", () => {
    const model = toCard(card, "en", "en")
    expect(model.href).toBe("/products/red%20shirt")
    expect(model.image).toBeNull()
    expect(model.priceText).toBe("$19.99")
  })

  it("passes the ready image src and srcset through", () => {
    const thumb = { url: "/i/a.jpg", width: 10, height: 10, srcset: "/i/a-1.jpg 1x" }
    expect(toCard({ ...card, thumb }, "en", "en").image).toEqual({
      src: "/i/a.jpg",
      srcset: "/i/a-1.jpg 1x",
      alt: "Red shirt",
    })
  })
})

describe("toCard language", () => {
  it("uses the localized section and prefix for a secondary language", () => {
    expect(toCard(card, "tr", "tr").href).toBe("/urunler/red%20shirt")
    expect(toCard(card, "en", "tr").href).toBe("/en/products/red%20shirt")
  })
})

describe("toProduct", () => {
  it("maps the read model to a page model with option value names", () => {
    const model = toProduct({
      name: "Shirt",
      slug: "shirt",
      description: "Soft",
      price: { min: 1000, max: 1200, currency: "USD" },
      options: [{ code: "size", values: [{ code: "m", name: "Medium" }] }],
      variants: [
        {
          id: "var_m",
          sku: "S-M",
          options: { size: "m" },
          prices: [{ amount: 1200 }],
          stock: "out",
        },
        { id: "var_x", sku: "S-X", options: {}, prices: [], stock: "in_stock" },
      ],
    })
    expect(model.priceText).toBe("From $10.00")
    expect(model.images).toEqual([])
    expect(model.seo).toEqual({ title: null, description: null })
    expect(model.hreflang).toEqual([])
    expect(model.variants).toEqual([
      { id: "var_m", sku: "S-M", label: "Medium", priceText: "$12.00", inStock: false },
      { id: "var_x", sku: "S-X", label: "S-X", priceText: "Price on request", inStock: true },
    ])
  })

  it("falls back to no images when the read model has none or bad ones", () => {
    const base = { name: "A", price: { min: null, max: null, currency: "USD" } }
    expect(toProduct(base).images).toEqual([])
    expect(toProduct({ ...base, images: "broken" }).images).toEqual([])
  })

  it("exposes the personalization definition with the requested language", () => {
    const model = toProduct(
      {
        name: "Mug",
        price: { min: 1000, max: 1000, currency: "USD" },
        personalization: {
          enabled: true,
          fields: [{ key: "engraving", type: "text", label: { en: "Engraving", tr: "Kazıma" } }],
        },
      },
      "tr",
    )
    expect(model.personalization?.fields).toEqual([
      {
        key: "engraving",
        type: "text",
        label: "Kazıma",
        required: false,
        maxLength: 250,
        pattern: null,
        multiline: false,
      },
    ])
  })

  it("has no personalization when the definition is disabled or absent", () => {
    const base = { name: "Mug", price: { min: 1000, max: 1000, currency: "USD" } }
    expect(toProduct(base).personalization).toBeNull()
    expect(toProduct({ ...base, personalization: { enabled: false } }).personalization).toBeNull()
  })
})
