import type { Split } from "../../tax"
import type { OrderState } from "../types"

/** Priced line as the order stored it; `taxAmount` is the line's `order_tax_lines` sum. */
export type AmendmentLine = {
  lineId: string
  variantId: string
  name: string
  sku: string | null
  quantity: number
  /** Shipped or delivered quantity; a line with any cannot be changed or removed. */
  shippedQuantity: number
  unitPriceNet: number
  unitPriceGross: number
  /** Sum of the line's tax rate basis points (`order_tax_lines.rate_bp`). */
  taxRateBp: number
  /** Stored line tax; used only to recover the inclusive/exclusive flag. */
  taxAmount: number
  /** Channel-level fallback when the stored tax does not disambiguate the flag. */
  includesTax: boolean
  /** Variant `unit_factor`; stock moves in units, not sale quantities. */
  unitFactor: number
}

/** Sellable variant a requested `add` line can be priced from (resolved by the loader). */
export type AmendmentVariant = {
  variantId: string
  name: string
  sku: string | null
  unitPriceNet: number
  unitPriceGross: number
  taxRateBp: number
  includesTax: boolean
  unitFactor: number
}

export type AmendmentEdit =
  | { kind: "quantity"; lineId: string; quantity: number }
  | { kind: "remove"; lineId: string }
  | { kind: "add"; variantId: string; quantity: number }

export type AmendmentInput = {
  state: OrderState
  currency: string
  lines: readonly AmendmentLine[]
  /** Catalog facts for the `add` edits only; an absent variant is reported as unknown. */
  variants: readonly AmendmentVariant[]
  edits: readonly AmendmentEdit[]
  /** Optimistic token read from `orders.updated_at`; the builder only passes it through. */
  version?: number
}

export type AmendmentBlocker =
  | { code: "ORDER_NOT_PLACED"; state: OrderState }
  | { code: "LINE_NOT_FOUND"; lineId: string }
  | { code: "UNKNOWN_VARIANT"; variantId: string }
  | { code: "INVALID_QUANTITY"; lineId?: string; variantId?: string }
  | { code: "LINE_SHIPPED"; lineId: string; shippedQuantity: number }
  | { code: "BELOW_SHIPPED"; lineId: string; quantity: number; shippedQuantity: number }
  | { code: "ORDER_HAS_DISCOUNTS" }
  | { code: "TOTAL_BELOW_HELD" }
  | { code: "ADD_MULTI_UNIT"; variantId: string }
  | { code: "INSUFFICIENT_STOCK"; variantId: string }
  | { code: "LINE_HAS_DOWNLOADS"; lineId: string }
  | { code: "MULTIPLE_TAX_ROWS"; lineId: string }
  | { code: "LINE_FULFILLED"; lineId: string }
  | { code: "LINE_MULTI_UNIT"; lineId: string }
  | { code: "STOCK_NOT_RESERVED" }
  | { code: "RESERVATION_INSUFFICIENT" }

export type AmendmentLinePrices = {
  quantity: number
  unitPriceNet: number
  unitPriceGross: number
}

export type AmendmentLineDiff = {
  /** `null` for a newly added line. */
  lineId: string | null
  variantId: string
  name: string
  sku: string | null
  change: "unchanged" | "increased" | "decreased" | "removed" | "added"
  before: AmendmentLinePrices | null
  after: AmendmentLinePrices | null
  beforeAmount: Split | null
  afterAmount: Split | null
}

export type AmendmentTotals = { net: number; tax: number; gross: number }

export type AmendmentStockDelta = { variantId: string; units: number }

/** Line-level preview; shipping, discounts and payments are outside it. */
export type AmendmentPreview = {
  currency: string
  state: OrderState
  /** `orders.updated_at` at preview time; an apply call must send it back as `expectedVersion`. */
  version?: number
  lines: AmendmentLineDiff[]
  totals: { before: AmendmentTotals; after: AmendmentTotals }
  stockDelta: AmendmentStockDelta[]
  blockers: AmendmentBlocker[]
}
