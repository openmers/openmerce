// Spreadsheet formula guard, shared by CSV export (adds it) and CSV import (removes it).

/** Leading characters a spreadsheet would treat as the start of a formula. */
export const RISKY_PREFIX = /^[=+\-@\t\r]/

/** Drops the quote an export added in front of such a value. */
export function unguardCsvCell(text: string): string {
  return text.startsWith("'") && RISKY_PREFIX.test(text.slice(1)) ? text.slice(1) : text
}
