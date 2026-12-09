const DEFAULT_LOCALE = "en-US"

/**
 * Edge-only display of a minor-unit amount (03-veri-kurallari: core stores integers, formatting
 * belongs to the edge). Fraction digits come from the currency: JPY 0, USD 2, KWD 3.
 */
export function formatPrice(minor: number, currency: string, locale = DEFAULT_LOCALE): string {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2
  return format.format(minor / 10 ** digits)
}

/** Plain decimal for data files: no symbol or grouping, `2500` USD becomes `"25.00"`. */
export function toMajorUnits(minor: number, currency: string): string {
  const format = new Intl.NumberFormat(DEFAULT_LOCALE, { style: "currency", currency })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2
  return (minor / 10 ** digits).toFixed(digits)
}
