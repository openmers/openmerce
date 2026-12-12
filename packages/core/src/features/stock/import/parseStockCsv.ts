import { RISKY_PREFIX, unguardCsvCell } from "../../../lib/csvGuard"
import { readCsvRecords } from "../../catalog/import/readRecords"

/** Boundary limit for one stock import. */
export const STOCK_IMPORT_MAX_ROWS = 5000

/** A row (or the header) that could not be applied; `line` is the 1-based physical CSV line. */
export type StockCsvRowError = { line: number; message: string }

export type StockCsvEntry = { line: number; sku: string; location: string; onHand: number }

export type StockCsvParseResult = {
  entries: StockCsvEntry[]
  errors: StockCsvRowError[]
  /** Non-blank data records after the header, valid or not. */
  dataRows: number
}

const COLUMNS = ["sku", "location", "on_hand"] as const

/** Quotes a value echoed back in a message so a spreadsheet never runs it as a formula. */
export function echo(value: string): string {
  const text = value.slice(0, 100)
  return `"${RISKY_PREFIX.test(text) ? `'${text}` : text}"`
}

/**
 * Parses `sku,location,on_hand` CSV text (header names case-insensitive, any order). Bad rows keep
 * their line and a reason; good rows are returned so the caller can still apply them.
 */
export function parseStockCsv(text: string): StockCsvParseResult {
  const { records, errors } = readCsvRecords(text)
  const headerRecord = records[0]
  if (!headerRecord) {
    if (errors.length > 0) return { entries: [], errors, dataRows: 0 }
    return { entries: [], errors: [{ line: 1, message: "header row is required" }], dataRows: 0 }
  }
  const dataRows = records.length - 1
  const header = headerRecord.cells.map((cell) => cell.trim().toLowerCase())
  const positions = COLUMNS.map((column) => header.indexOf(column))
  const missing = COLUMNS.filter((_, i) => positions[i] === -1)
  if (missing.length > 0) {
    const message = `missing required column(s): ${missing.join(", ")}`
    return { entries: [], errors: [{ line: headerRecord.line, message }], dataRows }
  }
  if (dataRows > STOCK_IMPORT_MAX_ROWS) {
    const message = `CSV has ${dataRows} data rows; the limit is ${STOCK_IMPORT_MAX_ROWS}`
    return { entries: [], errors: [{ line: headerRecord.line, message }], dataRows }
  }

  const entries: StockCsvEntry[] = []
  for (const record of records.slice(1)) {
    const [sku = "", location = "", rawOnHand = ""] = positions.map((position) =>
      unguardCsvCell((record.cells[position] ?? "").trim()),
    )
    const empty = COLUMNS.filter((_, i) => [sku, location, rawOnHand][i] === "")
    if (empty.length > 0) {
      errors.push({ line: record.line, message: `missing value(s): ${empty.join(", ")}` })
      continue
    }
    const onHand = Number(rawOnHand)
    if (!/^\d+$/.test(rawOnHand) || !Number.isSafeInteger(onHand)) {
      errors.push({
        line: record.line,
        message: `on_hand must be a whole number of at least 0, got ${echo(rawOnHand)}`,
      })
      continue
    }
    entries.push({ line: record.line, sku, location, onHand })
  }
  return { entries, errors, dataRows }
}
