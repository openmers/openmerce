import { withTimeout } from "../../extend"
import type { Address } from "../types"

/** One line sent to an external tax service; amounts are in minor units. */
export type ExternalTaxLine = {
  /** Caller-defined identifier echoed back in the result. */
  id: string
  /** Line amount in minor units (gross or net per the caller's convention). */
  amount: number
  /** Tax category code the caller resolved for this line. */
  category: string
}

/** A tax amount returned for one line; `tax` is in minor units. */
export type ExternalTaxAmount = {
  /** Matches `ExternalTaxLine.id`. */
  id: string
  /** Tax in minor units. */
  tax: number
  /** Rate in basis points when the service reports one. */
  rateBp?: number
}

/** Input shared by the external port and the built-in calculator. */
export type ExternalTaxInput = {
  lines: readonly ExternalTaxLine[]
  address: Address
  /** Currency code the caller is quoting in, when the service needs it. */
  currency?: string
}

/** A synchronous quote: either taxes per line or an explicit refusal. */
export type ExternalTaxQuote =
  | { ok: true; taxes: ExternalTaxAmount[] }
  | { ok: false; reason?: string }

/** Port an external tax service implements; `quote` may also reject to signal failure. */
export type ExternalTaxPort = {
  quote(input: ExternalTaxInput): Promise<ExternalTaxQuote>
}

/** Where the taxes came from; `fallback` means the built-in calculator ran. */
export type TaxQuoteSource = "external" | "fallback"

export type TaxQuoteResult = {
  source: TaxQuoteSource
  taxes: ExternalTaxAmount[]
}

export type QuoteWithFallbackOptions = {
  /** Milliseconds before the external call is abandoned. */
  timeoutMs?: number
  /** Injectable timer so tests and runtimes without global timers control the clock. */
  setTimer?: (fn: () => void, ms: number) => () => void
}

export const DEFAULT_EXTERNAL_TAX_TIMEOUT_MS = 2000

/**
 * Quotes tax through `port` and falls back to `internalCalc` on a timeout, a thrown error or an
 * explicit `ok: false`. The result records which path produced the numbers. Cart and checkout wiring
 * stays with the caller; this function only guards one external call.
 */
export async function quoteWithFallback(
  port: ExternalTaxPort,
  input: ExternalTaxInput,
  internalCalc: (input: ExternalTaxInput) => ExternalTaxAmount[],
  options: QuoteWithFallbackOptions = {},
): Promise<TaxQuoteResult> {
  try {
    const taxes = await withTimeout(
      async () => {
        const quote = await port.quote(input)
        if (!quote.ok) throw new Error(quote.reason ?? "external tax quote refused")
        return quote.taxes
      },
      {
        ms: options.timeoutMs ?? DEFAULT_EXTERNAL_TAX_TIMEOUT_MS,
        setTimer: options.setTimer,
      },
    )
    return { source: "external", taxes }
  } catch {
    return { source: "fallback", taxes: internalCalc(input) }
  }
}
