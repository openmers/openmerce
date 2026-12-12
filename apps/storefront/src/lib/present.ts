import { z } from "zod"
import type { ShopClient } from "./api"
import { renderMarkdown } from "./markdown"
import { type PersonalizationModel, toPersonalization } from "./personalization"
import type { CardRating } from "./ratings"
import { buildPath } from "./routes"

type Card = Awaited<ReturnType<ShopClient["catalog"]["list"]>>["items"][number]

// Presentation models: everything a theme template sees is already resolved (01-storefront).

export type ImageModel = { src: string; srcset: string | null; alt: string }
export type CardModel = {
  href: string
  name: string
  priceText: string
  image: ImageModel | null
  /** Approved rating aggregate for the card stars; null when there are none. */
  rating: CardRating | null
}
export type VariantModel = {
  /** Public variant id (`variants[].id`), the add-to-cart target. */
  id: string
  sku: string
  label: string
  priceText: string
  inStock: boolean
}
export type ProductSeo = { title: string | null; description: string | null }
export type ProductStockBucket = "out" | "low" | "in_stock"
export type ProductModel = {
  /** Public product id; absent only in hand-built models (structured data, tests). */
  id?: string | null
  title: string
  priceText: string
  description: string | null
  seo: ProductSeo
  hreflang: { lang: string; slug: string }[]
  /** Public ids of the channel-visible collections, first = primary for related products. */
  collections: string[]
  images: ImageModel[]
  variants: VariantModel[]
  /** Minor units; price for structured data (the rendered text stays `priceText`). */
  price: { min: number | null; max: number | null; currency: string }
  /** Best availability across variants, for structured data. */
  stockBucket: ProductStockBucket
  /** Product-level input definition inherited by variants without their own; `null` when disabled. */
  personalization: PersonalizationModel | null
}

// shortcut: fixed en-US formatting, switch to the channel's language once the API exposes it.
const LOCALE = "en-US"
const NO_PRICE = "Price on request"

/** Amounts are integers in the currency's minor unit. */
export function formatPrice(minor: number, currency: string): string {
  const format = new Intl.NumberFormat(LOCALE, { style: "currency", currency })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2
  return format.format(minor / 10 ** digits)
}

/** "€10.00", "From €10.00" for a range, a fixed text when there is no price. */
export function priceText(min: number | null, max: number | null, currency: string): string {
  if (min === null) return NO_PRICE
  const text = formatPrice(min, currency)
  return max !== null && max > min ? `From ${text}` : text
}

function image(img: Card["thumb"], alt: string): ImageModel | null {
  return img ? { src: img.url, srcset: img.srcset, alt } : null
}

export function toCard(
  card: Card,
  lang: string,
  defaultLang: string,
  rating: CardRating | null = null,
): CardModel {
  return {
    href: buildPath({ lang, section: "products", slug: card.slug }, defaultLang),
    name: card.name,
    priceText: priceText(card.priceMin, card.priceMax, card.currency),
    image: image(card.thumb, card.name),
    rating,
  }
}

const imageSchema = z.object({ url: z.string(), srcset: z.string().nullable().catch(null) })
// Only the fields the default theme renders; the rest of the read model is ignored.
const productViewSchema = z.object({
  product: z.string().optional(),
  name: z.string(),
  description: z.string().nullable().catch(null),
  seo: z
    .object({
      title: z.string().nullable().catch(null),
      description: z.string().nullable().catch(null),
    })
    .catch({ title: null, description: null }),
  hreflang: z.array(z.object({ lang: z.string(), slug: z.string() })).catch([]),
  collections: z.array(z.string()).catch([]),
  images: z.array(imageSchema).catch([]),
  options: z
    .array(
      z.object({
        code: z.string(),
        values: z.array(z.object({ code: z.string(), name: z.string() })),
      }),
    )
    .catch([]),
  price: z.object({
    min: z.number().nullable(),
    max: z.number().nullable(),
    currency: z.string(),
  }),
  variants: z
    .array(
      z.object({
        id: z.string(),
        sku: z.string(),
        options: z.record(z.string(), z.string()).catch({}),
        prices: z.array(z.object({ amount: z.number() })).catch([]),
        stock: z.string(),
      }),
    )
    .catch([]),
})

/** `shop.catalog.product` data → product page model; throws if the read model lacks core fields. */
export function toProduct(data: Record<string, unknown>, lang = "en"): ProductModel {
  const view = productViewSchema.parse(data)
  const { currency } = view.price
  const stockBucket: ProductStockBucket = view.variants.some((v) => v.stock === "in_stock")
    ? "in_stock"
    : view.variants.some((v) => v.stock === "low")
      ? "low"
      : "out"
  // Variant options are codes; show the translated value names.
  const valueName = (option: string, value: string) =>
    view.options.find((o) => o.code === option)?.values.find((v) => v.code === value)?.name ?? value
  return {
    id: view.product ?? null,
    title: view.name,
    priceText: priceText(view.price.min, view.price.max, currency),
    description: view.description,
    seo: view.seo,
    hreflang: view.hreflang,
    collections: view.collections,
    images: view.images.map((img) => ({ src: img.url, srcset: img.srcset, alt: view.name })),
    price: { min: view.price.min, max: view.price.max, currency },
    stockBucket,
    personalization: toPersonalization(data.personalization, lang),
    variants: view.variants.map((v) => {
      const amount = v.prices[0]?.amount ?? null
      return {
        id: v.id,
        sku: v.sku,
        label:
          Object.entries(v.options)
            .map(([option, value]) => valueName(option, value))
            .join(" / ") || v.sku,
        priceText: amount === null ? NO_PRICE : formatPrice(amount, currency),
        inStock: v.stock !== "out",
      }
    }),
  }
}

type Collection = Awaited<ReturnType<ShopClient["catalog"]["collection"]>>

export type CollectionLinkModel = { name: string; href: string }
export type CollectionModel = {
  title: string
  description: string | null
  seoTitle: string | null
  seoDescription: string | null
  robots: string | null
  parent: CollectionLinkModel | null
  children: CollectionLinkModel[]
  hreflang: { lang: string; slug: string }[]
}

/** `shop.catalog.collection` → collection page model with language-aware collection links. */
export function toCollection(
  collection: Collection,
  lang: string,
  defaultLang: string,
): CollectionModel {
  const link = (entry: { name: string; slug: string }): CollectionLinkModel => ({
    name: entry.name,
    href: buildPath({ lang, section: "collections", slug: entry.slug }, defaultLang),
  })
  return {
    title: collection.name,
    description: collection.description,
    seoTitle: collection.seoTitle,
    seoDescription: collection.seoDescription,
    robots: collection.robots,
    parent: collection.parent ? link(collection.parent) : null,
    children: collection.children.map(link),
    hreflang: collection.alternates,
  }
}

type Page = Awaited<ReturnType<ShopClient["catalog"]["page"]>>

export type PageModel = {
  title: string
  html: string
  seoTitle: string | null
  seoDescription: string | null
  robots: string | null
  hreflang: { lang: string; slug: string }[]
}

/** `shop.catalog.page` → content page model; the Markdown body is rendered to sanitized HTML. */
export function toPage(page: Page): PageModel {
  return {
    title: page.title,
    html: renderMarkdown(page.bodyMd),
    seoTitle: page.seoTitle,
    seoDescription: page.seoDescription,
    robots: page.robots,
    hreflang: page.alternates,
  }
}
