import {
  type ExternalTaxInput,
  type ExternalTaxPort,
  type QuoteWithFallbackOptions,
  quoteWithFallback,
} from "../../tax"
import type { CartData } from "../queries/cartData"
import { calculate } from "./calculate"
import { toAddress } from "./steps/quoteShipping"
import { sumTotals } from "./steps/sumTotals"
import type { CalcConfig, CartTotals, TotalsLine } from "./types"

export type CartTaxSource = "internal" | "external" | "fallback"

/**
 * Accepts only a quote that taxes every sent line with a whole, non-negative minor amount, and
 * never more than a tax-inclusive line's gross (its net would go negative).
 */
function validated(port: ExternalTaxPort, inclusive: ReadonlySet<string>): ExternalTaxPort {
  return {
    async quote(input) {
      const quote = await port.quote(input)
      if (!quote.ok) return quote
      const byId = new Map(quote.taxes.map((t) => [t.id, t.tax]))
      for (const l of input.lines) {
        const tax = byId.get(l.id)
        if (
          tax === undefined ||
          !Number.isSafeInteger(tax) ||
          tax < 0 ||
          (inclusive.has(l.id) && tax > l.amount)
        ) {
          return { ok: false, reason: `invalid external tax for line ${l.id}` }
        }
      }
      return quote
    },
  }
}

/** Rate the external quote implies for a line: the reported basis points, else tax over net. */
function externalRateBp(reported: number | undefined, tax: number, net: number): number {
  if (reported !== undefined && Number.isFinite(reported)) return Math.max(0, Math.round(reported))
  return net > 0 ? Math.round((tax * 10_000) / net) : 0
}

/** Replaces the line's tax keeping the price side fixed: gross for tax-inclusive, net otherwise. */
function retax(l: TotalsLine, tax: number, reportedRateBp: number | undefined): TotalsLine {
  const amount = l.amount - l.discount
  // taxRateIds stay the internal ones so the order keeps its tax line rows; amount and rate are external
  const net = l.includesTax ? amount - tax : amount
  const gross = l.includesTax ? amount : amount + tax
  return { ...l, tax, net, gross, rateBp: externalRateBp(reportedRateBp, tax, net) }
}

/**
 * Async wrapper around the pure `calculate`: line taxes may come from an external service, the
 * internal result is both the fallback and the source of everything else. Shipping tax always
 * stays internal. Each line sends its discounted amount in its price convention (gross when the
 * line includes tax, net otherwise).
 */
export async function calculateWithExternalTax(
  data: CartData,
  config: CalcConfig,
  port: ExternalTaxPort | undefined,
  options?: QuoteWithFallbackOptions,
): Promise<CartTotals & { taxSource: CartTaxSource }> {
  const internal = calculate(data, config)
  const address = toAddress(data.cart.shippingAddress)
  // no address: an external service cannot place the sale, the channel default zone applies
  if (!port || !address || internal.lines.length === 0) {
    return { ...internal, taxSource: "internal" }
  }
  const category = (id: number) =>
    config.tax.categories.find((c) => c.id === id)?.code ?? String(id)
  const input: ExternalTaxInput = {
    lines: internal.lines.map((l) => ({
      id: l.key,
      amount: l.amount - l.discount,
      category: category(l.taxCategoryId),
    })),
    address,
    currency: internal.currency,
  }
  const quoted = await quoteWithFallback(
    validated(port, new Set(internal.lines.filter((l) => l.includesTax).map((l) => l.key))),
    input,
    () => internal.lines.map((l) => ({ id: l.key, tax: l.tax })),
    options,
  )
  if (quoted.source === "fallback") return { ...internal, taxSource: "fallback" }
  const taxes = new Map(quoted.taxes.map((t) => [t.id, t]))
  const lines = internal.lines.map((l) => {
    const quotedLine = taxes.get(l.key)
    return retax(l, quotedLine?.tax ?? l.tax, quotedLine?.rateBp)
  })
  return {
    ...internal,
    lines,
    ...sumTotals(lines, internal.shipping),
    taxSource: "external",
  }
}
