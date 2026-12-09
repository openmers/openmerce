import { oc } from "@orpc/contract"
import { openapi } from "@orpc/openapi"
import { z } from "zod"
import { shopBlog } from "./blog"

// Storefront catalog (02-katalog §4): reads only the read model (`catalog_index`, `product_view`).
// Public, no internal id; cursors are opaque strings.

/** Ready to render: `url` is the original, `srcset` the generated widths (null = single size). */
export const shopImage = z.object({
  url: z.string(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  srcset: z.string().nullable(),
})

export const shopCatalogCard = z.object({
  product: z.string(),
  slug: z.string(),
  name: z.string(),
  sku: z.string(),
  thumb: shopImage.nullable(),
  priceMin: z.number().int().nullable(),
  priceMax: z.number().int().nullable(),
  currency: z.string(),
  stockBucket: z.enum(["out", "low", "in_stock"]),
  leadTimeDays: z.number().int().nullable(),
})

export const shopCatalogPage = z.object({
  items: z.array(shopCatalogCard),
  nextCursor: z.string().nullable(),
})

const shopCollectionLink = z.object({ name: z.string(), slug: z.string() })

export const shopPage = z.object({
  publicId: z.string(),
  title: z.string(),
  bodyMd: z.string(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  robots: z.string().nullable(),
  slug: z.string(),
  alternates: z.array(z.object({ lang: z.string(), slug: z.string() })),
})

export const shopCollection = z.object({
  publicId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  robots: z.string().nullable(),
  slug: z.string(),
  parent: shopCollectionLink.nullable(),
  children: z.array(shopCollectionLink),
  alternates: z.array(z.object({ lang: z.string(), slug: z.string() })),
})

/** One renderable navigation entry with resolved storefront `href` and nested children. */
export type ShopMenuItem = {
  label: string
  href: string
  children: ShopMenuItem[]
}

const shopMenuItemSchema: z.ZodType<ShopMenuItem> = z.lazy(() =>
  z.object({
    label: z.string(),
    href: z.string(),
    children: z.array(shopMenuItemSchema),
  }),
)

export const shopMenu = z.object({
  handle: z.string(),
  items: z.array(shopMenuItemSchema),
})

const cursor = z.string().max(512).optional()
const limit = z.number().int().min(1).max(100).optional()
const filters = {
  /** Collection public id. */
  collection: z.string().max(64).optional(),
  /** `facetCode:valueCode`, all required. */
  facets: z.array(z.string().max(129)).max(10).optional(),
}

export const shopCatalog = {
  ...shopBlog,
  /** Resolved channel basics for building language-aware storefront URLs. */
  channelInfo: oc.meta(openapi({ method: "GET", path: "/catalog/channel-info" })).output(
    z.object({
      code: z.string(),
      defaultLang: z.string(),
      langs: z.array(z.string()),
    }),
  ),
  list: oc
    .meta(openapi({ method: "GET", path: "/catalog/list" }))
    .input(
      z.object({
        ...filters,
        sort: z.enum(["default", "name", "newest", "price"]).optional(),
        cursor,
        limit,
      }),
    )
    .output(shopCatalogPage),
  facets: oc
    .meta(openapi({ method: "GET", path: "/catalog/facets" }))
    .input(z.object(filters))
    .output(
      z.object({
        items: z.array(z.object({ facet: z.string(), value: z.string(), count: z.number().int() })),
      }),
    ),
  search: oc
    .meta(openapi({ method: "GET", path: "/catalog/search" }))
    .input(z.object({ q: z.string().trim().min(1).max(200), cursor, limit }))
    .output(shopCatalogPage),
  /** The ready product page model (`product_view.data`); unknown slug 404. */
  product: oc
    .meta(openapi({ method: "GET", path: "/catalog/product" }))
    .input(z.object({ slug: z.string().min(1).max(200) }))
    .output(z.object({ product: z.record(z.string(), z.unknown()) })),
  /** The ready collection page model; unknown slug 404. */
  collection: oc
    .meta(openapi({ method: "GET", path: "/catalog/collection" }))
    .input(z.object({ slug: z.string().min(1).max(200) }))
    .output(shopCollection),
  /** The ready content page model; only a published page is served, unknown slug 404. */
  page: oc
    .meta(openapi({ method: "GET", path: "/catalog/page" }))
    .input(z.object({ slug: z.string().min(1).max(200) }))
    .output(shopPage),
  /** A channel's navigation menu with resolved storefront hrefs; unknown handle is empty, not an error. */
  menu: oc
    .meta(openapi({ method: "GET", path: "/catalog/menu" }))
    .input(
      z.object({ handle: z.string().min(1).max(40), lang: z.string().min(1).max(16).optional() }),
    )
    .output(shopMenu),
  /** An old slug of a published product/collection/page/post/tag: the current slug (301) or 404. */
  resolveSlug: oc
    .meta(openapi({ method: "GET", path: "/catalog/resolve-slug" }))
    .input(
      z.object({
        slug: z.string().min(1).max(200),
        kind: z.enum(["product", "collection", "page", "post", "postTag"]).default("product"),
      }),
    )
    .output(z.object({ slug: z.string() })),
  /** A manual/imported redirect for this storefront path: `{ to, status }` or 404. */
  redirect: oc
    .meta(openapi({ method: "GET", path: "/catalog/redirect" }))
    .input(z.object({ path: z.string().min(1).max(500) }))
    .output(z.object({ to: z.string(), status: z.union([z.literal(301), z.literal(302)]) })),
  /** One page of storefront sitemap entries (channel-visible records only). */
  sitemap: oc
    .meta(openapi({ method: "GET", path: "/catalog/sitemap" }))
    .input(
      z.object({
        type: z.enum(["products", "collections", "pages", "posts"]),
        lang: z.string().min(1).max(16),
        cursor: z.string().max(64).optional(),
        limit: z.number().int().min(1).max(1000).optional(),
      }),
    )
    .output(
      z.object({
        items: z.array(
          z.object({
            slug: z.string(),
            lastmod: z.number().int(),
            alternates: z.array(z.object({ lang: z.string(), slug: z.string() })),
          }),
        ),
        nextCursor: z.string().nullable(),
      }),
    ),
}
