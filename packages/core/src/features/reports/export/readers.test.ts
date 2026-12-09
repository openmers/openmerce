import { describe, expect, it } from "vitest"
import { collectCsv } from "./readers"
import type { ExportRow } from "./rows"

function loaderWith(total: number) {
  return async (after: number, limit: number): Promise<ExportRow[]> => {
    const rows: ExportRow[] = []
    for (let i = 1; i <= total; i++) {
      if (i > after) rows.push({ id: i, cells: [`row-${i}`] })
      if (rows.length >= limit) break
    }
    return rows
  }
}

describe("collectCsv", () => {
  it("stops at the row cap and reports truncation", async () => {
    const result = await collectCsv(loaderWith(5), "orders", 2)
    expect(result.rows).toBe(2)
    expect(result.truncated).toBe(true)
    expect(result.lines).toHaveLength(3)
  })

  it("does not mark an exact fit as truncated", async () => {
    const result = await collectCsv(loaderWith(2), "orders", 2)
    expect(result.rows).toBe(2)
    expect(result.truncated).toBe(false)
  })
})
