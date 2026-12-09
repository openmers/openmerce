// Pure CSV builder for the dashboard "Tax summary" section. Amounts are integer minor units in the
// source and are written as decimal major units using the currency's fraction digits. Every cell is
// guarded against spreadsheet formula injection (a leading `=`, `+`, `-`, `@`, tab or CR).

export type TaxSummaryRateRow = {
  rateBp: number
  salesBase: number
  salesTax: number
  refundBase: number
  refundTax: number
}

export type TaxSummaryCurrencyRow = { currency: string; rates: TaxSummaryRateRow[] }

const RISKY_PREFIX = /^[=+\-@\t\r]/

function currencyDigits(currency: string): number {
  try {
    const resolved = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
    }).resolvedOptions()
    return resolved.maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

/** `1400` USD → `"14.00"`, `1234` KWD → `"1.234"`, `1400` JPY → `"1400"`. */
export function formatMinorUnits(minor: number, digits: number): string {
  if (!Number.isFinite(minor)) return ""
  return (minor / 10 ** digits).toFixed(digits)
}

function csvCell(value: string): string {
  const guarded = RISKY_PREFIX.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded
}

/**
 * One row per currency and tax rate. Pure and deterministic so the same loaded data always yields
 * the same file; the caller turns the string into a `Blob` download.
 */
export function buildTaxSummaryCsv(currencies: readonly TaxSummaryCurrencyRow[]): string {
  const header = ["Currency", "Rate (bp)", "Sales base", "Sales tax", "Refund base", "Refund tax"]
  const lines = [header.map(csvCell).join(",")]
  for (const currency of currencies) {
    const digits = currencyDigits(currency.currency)
    for (const rate of currency.rates) {
      lines.push(
        [
          currency.currency,
          String(rate.rateBp),
          formatMinorUnits(rate.salesBase, digits),
          formatMinorUnits(rate.salesTax, digits),
          formatMinorUnits(rate.refundBase, digits),
          formatMinorUnits(rate.refundTax, digits),
        ]
          .map(csvCell)
          .join(","),
      )
    }
  }
  return lines.join("\n")
}
