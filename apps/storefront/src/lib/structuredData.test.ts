import { describe, expect, it } from "vitest"
import { jsonLdScript } from "./jsonld"
import type { ProductModel } from "./present"
import {
  absoluteUrl,
  breadcrumbJsonLd,
  collectionItemListJsonLd,
  organizationJsonLd,
  priceValue,
  productJsonLd,
  websiteJsonLd,
} from "./structuredData"

function product(overrides: Partial<ProductModel> = {}): ProductModel {
  return {
    title: "Desk Lamp",
    priceText: "€10.00",
    description: "A lamp",
    seo: { title: null, description: null },
    hreflang: [],
    collections: [],
    images: [
      { src: "/media/lamp.jpg", srcset: null, alt: "Desk Lamp" },
      { src: "https://cdn.test/lamp-2.jpg", srcset: null, alt: "Desk Lamp" },
    ],
    variants: [
      { id: "var_1", sku: "LAMP-1", label: "Black", priceText: "€10.00", inStock: true },
      { id: "var_2", sku: "LAMP-2", label: "White", priceText: "€12.00", inStock: true },
    ],
    price: { min: 1000, max: 1200, currency: "EUR" },
    stockBucket: "in_stock",
    personalization: null,
    ...overrides,
  }
}

describe("structured data", () => {
  it("builds Product with an AggregateOffer, absolute images and the first SKU", () => {
    const data = productJsonLd({
      product: product(),
      canonicalUrl: "https://shop.test/products/desk-lamp",
      origin: "https://shop.test",
    })
    expect(data).toMatchObject({
      "@type": "Product",
      name: "Desk Lamp",
      description: "A lamp",
      sku: "LAMP-1",
      image: ["https://shop.test/media/lamp.jpg", "https://cdn.test/lamp-2.jpg"],
      offers: {
        "@type": "AggregateOffer",
        lowPrice: "10.00",
        highPrice: "12.00",
        priceCurrency: "EUR",
        availability: "https://schema.org/InStock",
        offerCount: 2,
        url: "https://shop.test/products/desk-lamp",
      },
    })
  })

  it("adds aggregateRating only when approved reviews exist", () => {
    const ld = (rating?: { average: number | null; count: number } | null) =>
      productJsonLd({
        product: product(),
        canonicalUrl: "https://shop.test/products/x",
        origin: "https://shop.test",
        rating,
      })
    expect(ld({ average: 4.26, count: 3 }).aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.3,
      reviewCount: 3,
      bestRating: 5,
      worstRating: 1,
    })
    for (const none of [undefined, null, { average: null, count: 0 }]) {
      expect(ld(none).aggregateRating).toBeUndefined()
    }
  })

  it("maps stock buckets and uses a single Offer when min equals max", () => {
    const offer = (bucket: ProductModel["stockBucket"]) =>
      productJsonLd({
        product: product({ stockBucket: bucket, price: { min: 1000, max: 1000, currency: "EUR" } }),
        canonicalUrl: "https://shop.test/products/x",
        origin: "https://shop.test",
      }).offers as Record<string, unknown>
    expect(offer("in_stock")).toMatchObject({
      "@type": "Offer",
      availability: "https://schema.org/InStock",
      price: "10.00",
    })
    expect(offer("low").availability).toBe("https://schema.org/LimitedAvailability")
    expect(offer("out").availability).toBe("https://schema.org/OutOfStock")
  })

  it("omits offers when the product has no price", () => {
    const data = productJsonLd({
      product: product({ price: { min: null, max: null, currency: "EUR" } }),
      canonicalUrl: "https://shop.test/products/x",
      origin: "https://shop.test",
    })
    expect(data.offers).toBeUndefined()
  })

  it("escapes </script> in a product name inside the script payload", () => {
    const data = productJsonLd({
      product: product({ title: "</script><script>alert(1)</script>" }),
      canonicalUrl: "https://shop.test/products/x",
      origin: "https://shop.test",
    })
    const text = jsonLdScript(data)
    expect(text).not.toContain("</script>")
    expect(text).toContain("\\u003c/script>")
  })

  it("builds BreadcrumbList, WebSite and Organization", () => {
    expect(
      breadcrumbJsonLd([
        { name: "Home", url: "https://shop.test/" },
        { name: "Blog", url: "https://shop.test/blog" },
        { name: "Post" },
      ]),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://shop.test/" },
        { "@type": "ListItem", position: 2, name: "Blog", item: "https://shop.test/blog" },
        { "@type": "ListItem", position: 3, name: "Post" },
      ],
    })
    expect(websiteJsonLd({ name: "Store", url: "https://shop.test/" })).toMatchObject({
      "@type": "WebSite",
      name: "Store",
      url: "https://shop.test/",
    })
    expect(organizationJsonLd({ name: "Store", url: "https://shop.test/" })).toMatchObject({
      "@type": "Organization",
      name: "Store",
    })
  })

  it("adds a SearchAction to WebSite only when a search URL is given", () => {
    expect(
      websiteJsonLd({
        name: "Store",
        url: "https://shop.test/",
        searchUrl: "https://shop.test/search",
      }).potentialAction,
    ).toEqual({
      "@type": "SearchAction",
      target: "https://shop.test/search?q={search_term_string}",
      "query-input": "required name=search_term_string",
    })
    expect(websiteJsonLd({ name: "Store", url: "https://shop.test/" }).potentialAction).toBe(
      undefined,
    )
  })

  it("builds a collection ItemList with absolute URLs in display order", () => {
    expect(
      collectionItemListJsonLd({
        name: "Lamps",
        url: "https://shop.test/collections/lamps",
        origin: "https://shop.test",
        items: [
          { name: "Desk Lamp", href: "/products/desk-lamp" },
          { name: "Floor Lamp", href: "https://shop.test/products/floor-lamp" },
        ],
      }),
    ).toEqual({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Lamps",
      url: "https://shop.test/collections/lamps",
      numberOfItems: 2,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Desk Lamp",
          url: "https://shop.test/products/desk-lamp",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Floor Lamp",
          url: "https://shop.test/products/floor-lamp",
        },
      ],
    })
  })

  it("normalizes URLs and prices", () => {
    expect(absoluteUrl("https://shop.test", "/a.jpg")).toBe("https://shop.test/a.jpg")
    expect(absoluteUrl("https://shop.test", "a.jpg")).toBe("https://shop.test/a.jpg")
    expect(absoluteUrl("https://shop.test", "http://cdn.test/a.jpg")).toBe("http://cdn.test/a.jpg")
    expect(priceValue(1234, "USD")).toBe("12.34")
  })
})
