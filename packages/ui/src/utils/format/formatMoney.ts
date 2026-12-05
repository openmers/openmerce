const DEFAULT_LOCALE = "en-US"

/**
 * Formats an amount given in the currency's minor unit (e.g. cents).
 * The number of fraction digits comes from the currency: JPY 0, EUR 2, KWD 3.
 */
export function formatMoney(minor: number, currency: string, locale = DEFAULT_LOCALE): string {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2
  return format.format(minor / 10 ** digits)
}
