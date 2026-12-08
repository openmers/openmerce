/**
 * Integer minor units <-> decimal strings. iyzico expects decimal strings (`"10.50"`) and we
 * only ever send strings built with integer string maths, never floats.
 */
const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "HUF", "TWD"])
const THREE_DECIMAL = new Set(["BHD", "KWD", "OMR", "JOD", "TND"])

/** Minor-unit exponent of a currency; defaults to 2 (TRY, USD, EUR, ...). */
export function currencyExponent(currency: string): number {
  const code = currency.toUpperCase()
  if (ZERO_DECIMAL.has(code)) return 0
  if (THREE_DECIMAL.has(code)) return 3
  return 2
}

/** `1050` TRY -> `"10.50"`. No float arithmetic; `amount` is an integer minor-unit value. */
export function minorToDecimal(amount: number, currency: string): string {
  if (!Number.isInteger(amount)) throw new Error("iyzico: amount must be integer minor units")
  const exponent = currencyExponent(currency)
  const negative = amount < 0
  const digits = String(Math.abs(amount)).padStart(exponent + 1, "0")
  const whole = digits.slice(0, digits.length - exponent)
  const fraction = exponent === 0 ? "" : `.${digits.slice(digits.length - exponent)}`
  return `${negative ? "-" : ""}${whole}${fraction}`
}

/** `"10.50"` TRY -> `1050`. Parses the decimal string directly; never multiplies floats. */
export function decimalToMinor(value: string | number, currency: string): number {
  const exponent = currencyExponent(currency)
  const text = typeof value === "number" ? String(value) : value
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) {
    throw new Error("iyzico: invalid decimal amount")
  }
  const negative = text.startsWith("-")
  const unsigned = negative ? text.slice(1) : text
  const [whole = "0", fraction = ""] = unsigned.split(".")
  const digits = `${whole}${fraction.padEnd(exponent, "0").slice(0, exponent)}`
  const minor = Number.parseInt(digits === "" ? "0" : digits, 10)
  return negative ? -minor : minor
}
