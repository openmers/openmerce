import type { QuickOrderRow } from "./parseQuickOrderCsv"

export type AddManyStatus = "added" | "not_found" | "not_in_channel" | "multiple_error"
export type SkuLookup = { variantId: number; inChannel: boolean }

/**
 * Per-row outcome. `lookup` maps a sku to every variant carrying it; more than one match is
 * ambiguous and never guessed.
 */
export function buildAddManyResult(
  rows: readonly QuickOrderRow[],
  lookup: ReadonlyMap<string, readonly SkuLookup[]>,
): { sku: string; quantity: number; status: AddManyStatus; variantId?: number }[] {
  return rows.map((row) => {
    const matches = lookup.get(row.sku) ?? []
    const only = matches[0]
    if (matches.length === 0) return { ...row, status: "not_found" }
    if (matches.length > 1) return { ...row, status: "multiple_error" }
    if (!only?.inChannel) return { ...row, status: "not_in_channel" }
    return { ...row, status: "added", variantId: only.variantId }
  })
}
