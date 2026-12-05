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
