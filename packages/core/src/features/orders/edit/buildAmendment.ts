import { type SplitInput, splitGrossNet, splitLines } from "../../tax"
import { OrderError } from "../types"
import type {
  AmendmentBlocker,
  AmendmentInput,
  AmendmentLine,
  AmendmentLineDiff,
  AmendmentLinePrices,
  AmendmentPreview,
  AmendmentStockDelta,
  AmendmentTotals,
  AmendmentVariant,
} from "./types"

export type * from "./types"

/**
 * Recovers the inclusive/exclusive flag from the stored line tax (09-vergi). If neither direction
 * reproduces it, the channel default is kept; a 0 rate makes the flag irrelevant.
 */
function inferIncludesTax(line: AmendmentLine): boolean {
  if (line.taxAmount <= 0 || line.taxRateBp === 0) return line.includesTax
  const inclusive = splitGrossNet({
    amount: line.unitPriceGross * line.quantity,
    rateBp: line.taxRateBp,
    includesTax: true,
  }).tax
  const exclusive = splitGrossNet({
    amount: line.unitPriceNet * line.quantity,
    rateBp: line.taxRateBp,
    includesTax: false,
  }).tax
  if (inclusive === line.taxAmount && exclusive !== line.taxAmount) return true
  if (exclusive === line.taxAmount && inclusive !== line.taxAmount) return false
  return line.includesTax
}

function splitInput(
  unitPriceNet: number,
  unitPriceGross: number,
  quantity: number,
  rateBp: number,
  includesTax: boolean,
): SplitInput {
  const amount = (includesTax ? unitPriceGross : unitPriceNet) * quantity
  if (!Number.isSafeInteger(amount)) throw new OrderError("INVALID_INPUT", "amount is too large")
  return { amount, rateBp, includesTax }
}

const totalsOf = (s: { net: number; tax: number; gross: number } | undefined): AmendmentTotals => ({
  net: s?.net ?? 0,
  tax: s?.tax ?? 0,
  gross: s?.gross ?? 0,
})

const pricesOf = (line: AmendmentLine, quantity: number): AmendmentLinePrices => ({
  quantity,
  unitPriceNet: line.unitPriceNet,
  unitPriceGross: line.unitPriceGross,
})

/**
 * Pure amendment preview (07-siparis §4): per-line before/after price and quantity, line-level
 * totals from the shared tax helpers, stock units per variant and blockers. No database, no writes.
 * A blocked edit (shipped line, bad quantity, unknown variant) is not applied, so `after` stays the
 * current state for that line.
 */
export function buildAmendment(input: AmendmentInput): AmendmentPreview {
  const blockers: AmendmentBlocker[] = []
  if (input.state !== "placed") blockers.push({ code: "ORDER_NOT_PLACED", state: input.state })

  const byLine = new Map(input.lines.map((line) => [line.lineId, line]))
  const working = new Map(
    input.lines.map((line) => [line.lineId, { quantity: line.quantity, removed: false }]),
  )
  const variants = new Map(input.variants.map((variant) => [variant.variantId, variant]))
  const added: { variant: AmendmentVariant; quantity: number }[] = []

  for (const edit of input.edits) {
    if (edit.kind === "add") {
      if (!Number.isSafeInteger(edit.quantity) || edit.quantity < 1) {
        blockers.push({ code: "INVALID_QUANTITY", variantId: edit.variantId })
        continue
      }
      const variant = variants.get(edit.variantId)
      if (!variant) {
        blockers.push({ code: "UNKNOWN_VARIANT", variantId: edit.variantId })
        continue
      }
      added.push({ variant, quantity: edit.quantity })
      continue
    }
    const line = byLine.get(edit.lineId)
    if (!line) {
      blockers.push({ code: "LINE_NOT_FOUND", lineId: edit.lineId })
      continue
    }
    const state = working.get(line.lineId)
    if (!state) continue
    if (edit.kind === "remove") {
      if (line.shippedQuantity > 0) {
        blockers.push({
          code: "LINE_SHIPPED",
          lineId: line.lineId,
          shippedQuantity: line.shippedQuantity,
        })
        continue
      }
      state.quantity = 0
      state.removed = true
      continue
    }
    if (!Number.isSafeInteger(edit.quantity) || edit.quantity < 1) {
      blockers.push({ code: "INVALID_QUANTITY", lineId: line.lineId })
      continue
    }
    if (edit.quantity === line.quantity) continue
    if (line.shippedQuantity > 0) {
      blockers.push(
        edit.quantity < line.shippedQuantity
          ? {
              code: "BELOW_SHIPPED",
              lineId: line.lineId,
              quantity: edit.quantity,
              shippedQuantity: line.shippedQuantity,
            }
          : { code: "LINE_SHIPPED", lineId: line.lineId, shippedQuantity: line.shippedQuantity },
      )
      continue
    }
    state.quantity = edit.quantity
  }

  const diffs: AmendmentLineDiff[] = []
  const beforeSlots: (number | null)[] = []
  const afterSlots: (number | null)[] = []
  const beforeInputs: SplitInput[] = []
  const afterInputs: SplitInput[] = []

  for (const line of input.lines) {
    const state = working.get(line.lineId) ?? { quantity: line.quantity, removed: false }
    const includesTax = inferIncludesTax(line)
    beforeSlots.push(beforeInputs.length)
    beforeInputs.push(
      splitInput(
        line.unitPriceNet,
        line.unitPriceGross,
        line.quantity,
        line.taxRateBp,
        includesTax,
      ),
    )
    const after = state.removed
      ? null
      : splitInput(
          line.unitPriceNet,
          line.unitPriceGross,
          state.quantity,
          line.taxRateBp,
          includesTax,
        )
    afterSlots.push(after ? afterInputs.length : null)
    if (after) afterInputs.push(after)
    diffs.push({
      lineId: line.lineId,
      variantId: line.variantId,
      name: line.name,
      sku: line.sku,
      change: state.removed
        ? "removed"
        : state.quantity > line.quantity
          ? "increased"
          : state.quantity < line.quantity
            ? "decreased"
            : "unchanged",
      before: pricesOf(line, line.quantity),
      after: state.removed ? null : pricesOf(line, state.quantity),
      beforeAmount: null,
      afterAmount: null,
    })
  }

  for (const item of added) {
    beforeSlots.push(null)
    afterSlots.push(afterInputs.length)
    afterInputs.push(
      splitInput(
        item.variant.unitPriceNet,
        item.variant.unitPriceGross,
        item.quantity,
        item.variant.taxRateBp,
        item.variant.includesTax,
      ),
    )
    diffs.push({
      lineId: null,
      variantId: item.variant.variantId,
      name: item.variant.name,
      sku: item.variant.sku,
      change: "added",
      before: null,
      after: {
        quantity: item.quantity,
        unitPriceNet: item.variant.unitPriceNet,
        unitPriceGross: item.variant.unitPriceGross,
      },
      beforeAmount: null,
      afterAmount: null,
    })
  }

  const before = splitLines(beforeInputs)
  const after = splitLines(afterInputs)
  diffs.forEach((diff, index) => {
    const beforeSlot = beforeSlots[index]
    const afterSlot = afterSlots[index]
    diff.beforeAmount =
      beforeSlot === null || beforeSlot === undefined ? null : (before.lines[beforeSlot] ?? null)
    diff.afterAmount =
      afterSlot === null || afterSlot === undefined ? null : (after.lines[afterSlot] ?? null)
  })

  const units = new Map<string, number>()
  const move = (variantId: string, delta: number) => {
    if (delta === 0) return
    units.set(variantId, (units.get(variantId) ?? 0) + delta)
  }
  for (const line of input.lines) {
    const state = working.get(line.lineId)
    const afterQuantity = state?.removed ? 0 : (state?.quantity ?? line.quantity)
    move(line.variantId, (afterQuantity - line.quantity) * line.unitFactor)
  }
  for (const item of added) move(item.variant.variantId, item.quantity * item.variant.unitFactor)

  return {
    currency: input.currency,
    state: input.state,
    version: input.version,
    lines: diffs,
    totals: { before: totalsOf(before), after: totalsOf(after) },
    stockDelta: [...units].map(
      ([variantId, unitCount]): AmendmentStockDelta => ({ variantId, units: unitCount }),
    ),
    blockers,
  }
}
