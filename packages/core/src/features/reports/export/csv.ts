// Shared CSV cell guard (05-ticaret/16-raporlama.md section 5). A leading `=`, `+`, `-`, `@`, tab or
// CR would let a spreadsheet treat the value as a formula, so it is prefixed with a quote and then
// quoted when it contains a delimiter or newline. Every export uses this one function.

import { RISKY_PREFIX } from "../../../lib/csvGuard"

const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/

/** One CSV cell: formula-guarded, quoted only when it has to be. */
export function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value)
  // Numbers cannot carry a formula, and a quoted `-5` would stop being a number.
  const guarded = RISKY_PREFIX.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded
}

/** One CSV record from its cells. */
export function csvLine(cells: readonly (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(",")
}
