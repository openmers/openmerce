import type {
  CreateProductInput,
  FacetValueInput,
  ProductTranslationInput,
} from "../products/types"
import { UPSERT_MAX_ENTRIES } from "./upsertMany"

/** Boundary limit for one import; matches the upsert batch ceiling. */
export const PRODUCT_IMPORT_MAX_ROWS = UPSERT_MAX_ENTRIES

/** One data row read from the CSV, with the physical line its record started on. */
export type ProductCsvEntry = { line: number; input: CreateProductInput }

/** A row (or the header) that could not become an input; `line` is 1-based. */
export type ProductCsvRowError = { line: number; message: string }

export type ProductCsvParseResult = {
  entries: ProductCsvEntry[]
  errors: ProductCsvRowError[]
  /** Non-blank data records after the header, valid or not. */
  dataRows: number
}

type Record = { line: number; cells: string[] }

const COLUMNS = new Set([
  "sku",
  "name",
  "slug",
  "lang",
  "description",
  "seotitle",
  "seodescription",
  "taxcategorycode",
  "facetvalues",
])

const REQUIRED = ["sku", "name", "taxcategorycode"]

/**
 * Reads RFC-4180-style records: quoted fields, escaped quotes (`""`), commas and newlines inside
 * quotes, CRLF, a leading BOM and blank lines. Blank lines are not data rows and are skipped.
 */
function readRecords(text: string): { records: Record[]; errors: ProductCsvRowError[] } {
  const records: Record[] = []
  const errors: ProductCsvRowError[] = []
  let cells: string[] = []
  let field = ""
  let inQuotes = false
  let line = 1
  let recordLine = 1
  let index = text.charCodeAt(0) === 0xfeff ? 1 : 0

  const endField = () => {
    cells.push(field)
    field = ""
  }
  const endRecord = () => {
    endField()
    const blank = cells.every((cell) => cell.trim() === "")
    if (!blank) records.push({ line: recordLine, cells })
    cells = []
    recordLine = line
  }

  for (; index < text.length; index++) {
    const character = text[index]
    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index++
        } else {
          inQuotes = false
        }
      } else {
        field += character
        if (character === "\n") line++
      }
      continue
    }
    if (character === '"') {
      inQuotes = true
      continue
    }
    if (character === ",") {
      endField()
      continue
    }
    if (character === "\r") {
      if (text[index + 1] === "\n") continue
      endRecord()
      line++
      recordLine = line
      continue
    }
    if (character === "\n") {
      endRecord()
      line++
      recordLine = line
      continue
    }
    field += character
  }

  if (inQuotes) {
    errors.push({ line: recordLine, message: "unterminated quoted field" })
    return { records: [], errors }
  }
  if (field !== "" || cells.length > 0) endRecord()
  return { records, errors }
}

function parseFacetValues(value: string): FacetValueInput[] | ProductCsvRowError {
  const pairs = value
    .split("|")
    .map((pair) => pair.trim())
    .filter((pair) => pair !== "")
  const out: FacetValueInput[] = []
  for (const pair of pairs) {
    const separator = pair.indexOf(":")
    if (separator <= 0 || separator === pair.length - 1) {
      return { line: 0, message: `facet value must be facetCode:code, got "${pair}"` }
    }
    out.push({
      facetCode: pair.slice(0, separator).trim(),
      code: pair.slice(separator + 1).trim(),
    })
  }
  return out
}

function missingRequired(cells: Map<string, string>): string[] {
  return REQUIRED.filter((column) => (cells.get(column) ?? "") === "")
}

function toEntry(
  record: Record,
  header: Map<string, number>,
  columnCount: number,
  defaultLang: string,
): ProductCsvEntry | ProductCsvRowError {
  if (record.cells.length !== columnCount) {
    return {
      line: record.line,
      message: `expected ${columnCount} columns, got ${record.cells.length}`,
    }
  }
  const cells = new Map<string, string>()
  for (const [column, position] of header) cells.set(column, (record.cells[position] ?? "").trim())

  const missing = missingRequired(cells)
  if (missing.length > 0) {
    return { line: record.line, message: `missing required field(s): ${missing.join(", ")}` }
  }

  const translation: ProductTranslationInput = {
    lang: cells.get("lang") || defaultLang,
    name: cells.get("name") ?? "",
  }
  const slug = cells.get("slug")
  if (slug) translation.slug = slug
  const description = cells.get("description")
  if (description) translation.description = description
  const seoTitle = cells.get("seotitle")
  if (seoTitle) translation.seoTitle = seoTitle
  const seoDescription = cells.get("seodescription")
  if (seoDescription) translation.seoDescription = seoDescription

  const entry: ProductCsvEntry = {
    line: record.line,
    input: {
      translations: [translation],
      variants: [
        {
          sku: cells.get("sku") ?? "",
          taxCategoryCode: cells.get("taxcategorycode") ?? "",
        },
      ],
    },
  }

  const facets = cells.get("facetvalues")
  if (facets) {
    const parsed = parseFacetValues(facets)
    if (!Array.isArray(parsed)) return { line: record.line, message: parsed.message }
    entry.input.facetValues = parsed
  }
  return entry
}

/**
 * Parses product CSV text into `CreateProductInput` rows. The first non-blank record is the header;
 * header names are case-insensitive. Each bad row keeps its physical start line, and no row is
 * dropped silently. The caller still validates each input against the contract schema.
 */
export function parseProductCsv(text: string, defaultLang: string): ProductCsvParseResult {
  const { records, errors } = readRecords(text)
  const headerRecord = records[0]
  if (!headerRecord) {
    if (errors.length > 0) return { entries: [], errors, dataRows: 0 }
    return { entries: [], errors: [{ line: 1, message: "header row is required" }], dataRows: 0 }
  }
  const columnCount = headerRecord.cells.length

  const header = new Map<string, number>()
  const unknown: string[] = []
  headerRecord.cells.forEach((raw, position) => {
    const column = raw.trim().toLowerCase()
    if (column === "") return
    if (!COLUMNS.has(column) || header.has(column)) {
      unknown.push(raw.trim())
      return
    }
    header.set(column, position)
  })
  if (unknown.length > 0) {
    errors.push({
      line: headerRecord.line,
      message: `unknown or duplicate column(s): ${unknown.join(", ")}`,
    })
  }
  const missing = REQUIRED.filter((column) => !header.has(column))
  if (missing.length > 0) {
    errors.push({
      line: headerRecord.line,
      message: `missing required column(s): ${missing.join(", ")}`,
    })
  }
  if (errors.length > 0) {
    return { entries: [], errors, dataRows: Math.max(0, records.length - 1) }
  }

  const entries: ProductCsvEntry[] = []
  for (const record of records.slice(1)) {
    const parsed = toEntry(record, header, columnCount, defaultLang)
    if ("input" in parsed) entries.push(parsed)
    else errors.push(parsed)
  }
  return { entries, errors, dataRows: records.length - 1 }
}
