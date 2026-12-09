import {
  BLOG,
  CATALOG_LISTINGS,
  categoryTag,
  menuTag,
  PAGES,
  priceListTag,
  productTag,
  REDIRECTS,
  SHELL,
} from "./tags"

/** Values the handler knows about the response; a missing value simply produces no tag. */
export type CacheTagParams = {
  /** Product public id (`prd_...`), not the internal integer id. */
  product?: string
  /** Category/collection public id. */
  category?: string
  /** Price list public ids the segment was built from. */
  priceLists?: readonly string[]
  /** Product public ids the response contains; each becomes a `product:` tag. */
  products?: readonly string[]
  /** Navigation menu public id the response renders; becomes its `menu:` tag. */
  menu?: string
}

export type CachePolicy = {
  /** Browser freshness in seconds. */
  maxAge: number
  /** Shared-cache freshness in seconds. */
  sMaxAge: number
  tags: (params: CacheTagParams) => readonly string[]
}

function catalogTags(params: CacheTagParams): string[] {
  return productTags(params)
}

/** Listings also carry the catalog-wide tag so a membership change evicts them (see `CATALOG_LISTINGS`). */
function listingTags(params: CacheTagParams): string[] {
  return [CATALOG_LISTINGS, ...productTags(params)]
}

/** A menu read also depends on content visibility, so content writes evict it too. */
function menuTags(params: CacheTagParams): string[] {
  const tags = [CATALOG_LISTINGS, PAGES, BLOG]
  if (params.menu) tags.push(menuTag(params.menu))
  return tags
}

function productTags(params: CacheTagParams): string[] {
  const tags: string[] = []
  if (params.product) tags.push(productTag(params.product))
  if (params.category) tags.push(categoryTag(params.category))
  for (const priceList of params.priceLists ?? []) tags.push(priceListTag(priceList))
  for (const product of new Set(params.products ?? [])) {
    if (product.trim().length > 0) tags.push(productTag(product))
  }
  return tags
}

const HEALTH: CachePolicy = {
  maxAge: 30,
  sMaxAge: 60,
  tags: () => [SHELL],
}

/**
 * Allow-list, not intuition (`05-onbellek.md` §1): only the public catalog reads below may enter a
 * shared cache. Cart, checkout, account, order and admin routes are deliberately absent, so they fall
 * through to `private, no-store`.
 *
 * The catalog paths mirror the catalog router reads exposed as GET by the contract; a handler passes
 * the product public ids it returned so the response carries one `product:` tag per product.
 */
const PUBLIC_ROUTES: Readonly<Record<string, CachePolicy>> = {
  "/health": HEALTH,
  "/catalog/channel-info": { maxAge: 60, sMaxAge: 300, tags: () => [] },
  "/catalog/list": { maxAge: 60, sMaxAge: 300, tags: listingTags },
  "/catalog/facets": { maxAge: 120, sMaxAge: 600, tags: listingTags },
  "/catalog/search": { maxAge: 30, sMaxAge: 60, tags: listingTags },
  "/catalog/product": { maxAge: 60, sMaxAge: 300, tags: catalogTags },
  "/catalog/collection": { maxAge: 60, sMaxAge: 300, tags: listingTags },
  "/catalog/resolve-slug": { maxAge: 60, sMaxAge: 300, tags: listingTags },
  "/catalog/page": { maxAge: 60, sMaxAge: 300, tags: () => [PAGES] },
  "/catalog/menu": { maxAge: 60, sMaxAge: 300, tags: menuTags },
  "/catalog/post": { maxAge: 60, sMaxAge: 300, tags: () => [BLOG] },
  "/catalog/posts": { maxAge: 60, sMaxAge: 300, tags: () => [BLOG] },
  "/catalog/post-tag": { maxAge: 60, sMaxAge: 300, tags: () => [BLOG] },
  "/catalog/redirect": { maxAge: 60, sMaxAge: 300, tags: () => [REDIRECTS] },
  "/catalog/sitemap": { maxAge: 60, sMaxAge: 300, tags: () => [CATALOG_LISTINGS, PAGES, BLOG] },
}

/** `/api` is the OpenAPI surface; policy keys are contract paths, so the prefix is dropped. */
function normalized(path: string): string {
  const withoutQuery = path.split("?", 1)[0] ?? ""
  const trimmed = withoutQuery.length > 1 ? withoutQuery.replace(/\/+$/, "") : withoutQuery
  const surface = trimmed.startsWith("/api/") ? trimmed.slice(4) : trimmed
  // Catalog reads keep the shop surface in the generated procedure path; the allow-list is surface-free.
  return surface.startsWith("/shop/") ? surface.slice(5) : surface
}

/** The policy for a request path, or `undefined` (the caller then writes `private, no-store`). */
export function cachePolicy(path: string): CachePolicy | undefined {
  return PUBLIC_ROUTES[normalized(path)]
}
