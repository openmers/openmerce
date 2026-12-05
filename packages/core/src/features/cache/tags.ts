/**
 * Cache tags (`05-onbellek.md`): a write purges the tags of what changed. Tags carry public ids only;
 * internal integer ids must never reach a response header.
 */

/** The storefront shell (layout, navigation, theme) — purged when the shell itself changes. */
export const SHELL = "shell"

function tagPart(name: string, value: string): string {
  const trimmed = value.trim()
  if (trimmed.length === 0) throw new RangeError(`${name} cannot be empty`)
  if (/[\s,]/.test(trimmed)) throw new RangeError(`${name} cannot contain whitespace or commas`)
  return trimmed
}

export function productTag(publicId: string): string {
  return `product:${tagPart("product public id", publicId)}`
}

export function categoryTag(publicId: string): string {
  return `category:${tagPart("category public id", publicId)}`
}

export function priceListTag(publicId: string): string {
  return `pl:${tagPart("price list public id", publicId)}`
}
