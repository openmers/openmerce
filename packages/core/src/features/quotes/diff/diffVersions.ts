export type QuoteLine = { sku: string; quantity: number; unitPrice: number }
export type QuoteVersion = { lines: readonly QuoteLine[]; total: number }

export type QuoteDiff = {
  added: QuoteLine[]
  removed: QuoteLine[]
  changed: { sku: string; quantity?: [number, number]; unitPrice?: [number, number] }[]
  total?: [number, number]
}

/** Line-by-line change between two quote versions, keyed by sku. */
export function diffVersions(before: QuoteVersion, after: QuoteVersion): QuoteDiff {
  const old = new Map(before.lines.map((line) => [line.sku, line]))
  const next = new Map(after.lines.map((line) => [line.sku, line]))
  const changed: QuoteDiff["changed"] = []
  for (const [sku, line] of next) {
    const prev = old.get(sku)
    if (!prev) continue
    const entry: QuoteDiff["changed"][number] = { sku }
    if (prev.quantity !== line.quantity) entry.quantity = [prev.quantity, line.quantity]
    if (prev.unitPrice !== line.unitPrice) entry.unitPrice = [prev.unitPrice, line.unitPrice]
    if (entry.quantity || entry.unitPrice) changed.push(entry)
  }
  return {
    added: after.lines.filter((line) => !old.has(line.sku)),
    removed: before.lines.filter((line) => !next.has(line.sku)),
    changed,
    ...(before.total !== after.total
      ? { total: [before.total, after.total] as [number, number] }
      : {}),
  }
}
