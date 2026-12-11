/** A row (or the header) that could not become an input; `line` is 1-based. */
export type ProductCsvRowError = { line: number; message: string }

export type CsvRecord = { line: number; cells: string[] }

/**
 * Reads RFC-4180-style records: quoted fields, escaped quotes (`""`), commas and newlines inside
 * quotes, CRLF, a leading BOM and blank lines. Blank lines are not data rows and are skipped.
 */
export function readCsvRecords(text: string): {
  records: CsvRecord[]
  errors: ProductCsvRowError[]
} {
  const records: CsvRecord[] = []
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
