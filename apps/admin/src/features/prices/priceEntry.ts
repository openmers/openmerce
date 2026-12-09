import { toMinorUnits } from "./money"

export type PriceEntryValues = {
  variantPublicId: string
  amount: string
  compareAt: string
}

export type PriceEntryItem = {
  variantPublicId: string
  amount: number
  compareAtAmount: number | null
}

/**
 * Converts the editable major-unit fields to integer minor units for `prices.set`. A variant with a
 * blank or malformed amount (or compare-at) is reported in `invalid` and left out of `items`.
 */
export function buildPriceItems(
  entries: PriceEntryValues[],
  currency: string,
): { items: PriceEntryItem[]; invalid: string[] } {
  const items: PriceEntryItem[] = []
  const invalid: string[] = []
  for (const entry of entries) {
    const amount = toMinorUnits(entry.amount, currency)
    const compareAtText = entry.compareAt.trim()
    const compareAt = compareAtText === "" ? null : toMinorUnits(compareAtText, currency)
    if (amount === null || (compareAtText !== "" && compareAt === null)) {
      invalid.push(entry.variantPublicId)
      continue
    }
    items.push({ variantPublicId: entry.variantPublicId, amount, compareAtAmount: compareAt })
  }
  return { items, invalid }
}
