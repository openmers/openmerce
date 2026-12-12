export type QuickOrderRow = { sku: string; quantity: number }
export type QuickOrderParse = { rows: QuickOrderRow[]; errors: { line: number; message: string }[] }

export const QUICK_ORDER_MAX_ROWS = 500

/** Parses `sku,quantity` lines; a header line, blanks and `#` comments are skipped. */
export function parseQuickOrderCsv(text: string): QuickOrderParse {
  const rows: QuickOrderRow[] = []
  const errors: QuickOrderParse["errors"] = []
  let first = true
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (line === "" || line.startsWith("#")) return
    const [sku = "", qty = ""] = line.split(/[,;\t]/).map((part) => part.trim())
    const isHeader = first && sku.toLowerCase() === "sku"
    first = false
    if (isHeader) return
    const quantity = Number(qty)
    if (sku === "" || !Number.isInteger(quantity) || quantity < 1) {
      errors.push({
        line: index + 1,
        message: "Expected `sku,quantity` with a positive whole quantity.",
      })
    } else if (rows.length >= QUICK_ORDER_MAX_ROWS) {
      errors.push({ line: index + 1, message: `At most ${QUICK_ORDER_MAX_ROWS} rows.` })
    } else rows.push({ sku, quantity })
  })
  return { rows, errors }
}
