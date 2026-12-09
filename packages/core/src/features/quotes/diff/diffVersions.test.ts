import { expect, it } from "vitest"
import { diffVersions } from "./diffVersions"

it("reports added, removed and changed lines and the total", () => {
  const diff = diffVersions(
    {
      lines: [
        { sku: "A", quantity: 1, unitPrice: 100 },
        { sku: "B", quantity: 2, unitPrice: 50 },
      ],
      total: 200,
    },
    {
      lines: [
        { sku: "A", quantity: 3, unitPrice: 90 },
        { sku: "C", quantity: 1, unitPrice: 10 },
      ],
      total: 280,
    },
  )
  expect(diff.added.map((l) => l.sku)).toEqual(["C"])
  expect(diff.removed.map((l) => l.sku)).toEqual(["B"])
  expect(diff.changed).toEqual([{ sku: "A", quantity: [1, 3], unitPrice: [100, 90] }])
  expect(diff.total).toEqual([200, 280])
  expect(diffVersions({ lines: [], total: 0 }, { lines: [], total: 0 })).toEqual({
    added: [],
    removed: [],
    changed: [],
  })
})
