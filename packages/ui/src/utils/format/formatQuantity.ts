const DEFAULT_LOCALE = "en-US"

/** Formats a quantity as an integer with locale-aware digit grouping. */
export function formatQuantity(quantity: number, locale = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(quantity)
}
