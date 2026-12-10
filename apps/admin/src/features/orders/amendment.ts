import { RpcError } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

/**
 * Pure helpers for the order amendment panel: build contract edits from the local rows, tell a
 * fresh preview from an outdated one, and read the server's refusal message verbatim.
 */

export type AmendEdit =
  | { kind: "quantity"; lineId: string; quantity: number }
  | { kind: "remove"; lineId: string }

type AmendmentPrices = { quantity: number; unitPriceNet: number; unitPriceGross: number }
export type AmendmentSplit = { net: number; tax: number; gross: number }

export type AmendmentBlocker = {
  code:
    | "ORDER_NOT_PLACED"
    | "LINE_NOT_FOUND"
    | "UNKNOWN_VARIANT"
    | "INVALID_QUANTITY"
    | "LINE_SHIPPED"
    | "BELOW_SHIPPED"
    | "ORDER_HAS_DISCOUNTS"
    | "TOTAL_BELOW_HELD"
    | "ADD_MULTI_UNIT"
    | "INSUFFICIENT_STOCK"
    | "LINE_HAS_DOWNLOADS"
    | "MULTIPLE_TAX_ROWS"
    | "LINE_FULFILLED"
    | "LINE_MULTI_UNIT"
    | "STOCK_NOT_RESERVED"
    | "RESERVATION_INSUFFICIENT"
  lineId?: string
  variantId?: string
  state?: string
  quantity?: number
  shippedQuantity?: number
}

export type AmendmentLine = {
  lineId: string | null
  variantId: string
  name: string
  sku: string | null
  change: "unchanged" | "increased" | "decreased" | "removed" | "added"
  before: AmendmentPrices | null
  after: AmendmentPrices | null
  beforeAmount: AmendmentSplit | null
  afterAmount: AmendmentSplit | null
}

export type AmendmentPreview = {
  currency: string
  state: string
  version: number
  lines: AmendmentLine[]
  totals: { before: AmendmentSplit; after: AmendmentSplit }
  stockDelta: { variantId: string; units: number }[]
  blockers: AmendmentBlocker[]
}

export type AmendableLine = { id: string; quantity: number }

const MAX_QUANTITY = 1_000_000

/** Clamps a typed quantity into the contract range; empty or bad input becomes one unit. */
export function normalizeQuantity(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(value)))
}

/** Contract edits for the rows the admin changed; untouched lines stay out of the request. */
export function buildEdits(
  lines: readonly AmendableLine[],
  quantities: Readonly<Record<string, number>>,
  removed: Readonly<Record<string, boolean>>,
): AmendEdit[] {
  const edits: AmendEdit[] = []
  for (const line of lines) {
    if (removed[line.id]) {
      edits.push({ kind: "remove", lineId: line.id })
      continue
    }
    const quantity = normalizeQuantity(quantities[line.id] ?? line.quantity)
    if (quantity !== line.quantity) {
      edits.push({ kind: "quantity", lineId: line.id, quantity })
    }
  }
  return edits
}

/**
 * Stable identity of an edit list. A preview is only fresh while its signature matches the current
 * rows, so any change to a quantity or a removal invalidates it.
 */
export function editSignature(edits: readonly AmendEdit[]): string {
  const canonical = edits
    .map((edit) =>
      edit.kind === "remove"
        ? { kind: edit.kind, lineId: edit.lineId }
        : { kind: edit.kind, lineId: edit.lineId, quantity: edit.quantity },
    )
    .sort((left, right) => left.lineId.localeCompare(right.lineId))
  return JSON.stringify(canonical)
}

/** Shows only the lines the preview actually changed. */
export function changedLines(preview: AmendmentPreview): AmendmentLine[] {
  return preview.lines.filter((line) => line.change !== "unchanged")
}

const BLOCKER_TEXT: Record<AmendmentBlocker["code"], string> = {
  ORDER_NOT_PLACED: "Only a placed order can be edited.",
  LINE_NOT_FOUND: "An edited line no longer exists.",
  UNKNOWN_VARIANT: "The selected variant is unknown.",
  INVALID_QUANTITY: "A quantity is outside the allowed range.",
  LINE_SHIPPED: "A shipped line cannot be changed.",
  BELOW_SHIPPED: "The quantity is below the shipped quantity.",
  ORDER_HAS_DISCOUNTS: "The order has discounts; adjust them before editing lines.",
  TOTAL_BELOW_HELD: "The new total is below the amount already captured or authorized.",
  ADD_MULTI_UNIT: "A bundle or multi-unit variant cannot be added.",
  INSUFFICIENT_STOCK: "There is not enough sellable stock.",
  LINE_HAS_DOWNLOADS: "A line with granted downloads cannot be removed.",
  MULTIPLE_TAX_ROWS: "A line with several tax rows cannot be changed.",
  LINE_FULFILLED: "A line with fulfillments cannot be changed.",
  LINE_MULTI_UNIT: "A bundle or multi-unit line cannot be changed.",
  STOCK_NOT_RESERVED: "The order's stock is no longer held by its reservation.",
  RESERVATION_INSUFFICIENT: "The reservation does not cover the change.",
}

/** Human sentence for one server blocker. */
export function blockerText(blocker: AmendmentBlocker): string {
  return BLOCKER_TEXT[blocker.code] ?? blocker.code
}

/**
 * The API's own refusal text, verbatim. The API can refuse an apply for reasons the preview does
 * not report (a stale version, stock won in a race), so this text must reach the admin unchanged.
 */
export function serverMessage(error: unknown): string {
  if (error instanceof RpcError) return error.message
  return toApiError(error).message
}
