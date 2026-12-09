import { csvLine } from "./csv"
import { type CsvResult, EXPORT_PAGE, HEADERS, type RowLoader } from "./rows"
import type { ExportKind } from "./types"

/**
 * Reads pages until exhausted or `maxRows` is reached. It fetches one extra row past the limit to
 * report truncation instead of silently cutting the file.
 */
export async function collectCsv(
  loader: RowLoader,
  kind: ExportKind,
  maxRows: number,
): Promise<CsvResult> {
  const lines = [csvLine(HEADERS[kind])]
  let rows = 0
  let after = 0
  let truncated = false
  for (;;) {
    const remaining = maxRows - rows
    const want = Math.min(EXPORT_PAGE, remaining + 1)
    const page = await loader(after, want)
    if (page.length === 0) break
    const take = Math.min(page.length, remaining)
    if (take === 0) {
      truncated = true
      break
    }
    for (let i = 0; i < take; i++) lines.push(csvLine(page[i]?.cells ?? []))
    rows += take
    const last = page[take - 1]
    if (last) after = last.id
    if (take < page.length) {
      truncated = true
      break
    }
    if (page.length < want) break
  }
  return { lines, rows, truncated }
}
