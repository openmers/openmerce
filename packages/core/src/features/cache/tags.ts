/**
 * Cache tags (`05-onbellek.md`): a write purges the tags of what changed. Tags carry public ids only;
 * internal integer ids must never reach a response header.
 */

/** The storefront shell (layout, navigation, theme) — purged when the shell itself changes. */
export const SHELL = "shell"

/** Storefront redirect lookups; a redirect write purges it so the next 404 checks the new table. */
export const REDIRECTS = "redirects"

/** Content pages; a page write purges it so the next storefront read rebuilds the page. */
export const PAGES = "pages"

/** Blog posts and tags; a blog write purges it so the next storefront read rebuilds. */
export const BLOG = "blog"

function tagPart(name: string, value: string): string {
  const trimmed = value.trim()
  if (trimmed.length === 0) throw new RangeError(`${name} cannot be empty`)
  if (/[\s,]/.test(trimmed)) throw new RangeError(`${name} cannot contain whitespace or commas`)
  return trimmed
}

/**
 * Carried by catalog listings (list, facets, search): which products a listing contains changes when a
 * product is created, activated or edited, which a per-product tag cannot evict from a listing that did
 * not contain the product yet (an empty listing included).
 */
export const CATALOG_LISTINGS = "catalog"

export function productTag(publicId: string): string {
  return `product:${tagPart("product public id", publicId)}`
}

export function categoryTag(publicId: string): string {
  return `category:${tagPart("category public id", publicId)}`
}

export function priceListTag(publicId: string): string {
  return `pl:${tagPart("price list public id", publicId)}`
}

/** One navigation menu; a menu write purges its tag so the next storefront read rebuilds. */
export function menuTag(publicId: string): string {
  return `menu:${tagPart("menu public id", publicId)}`
}
