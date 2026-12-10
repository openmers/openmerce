import { describe, expect, it } from "vitest"
import { RpcError } from "../../lib/api"
import {
  type AmendmentPreview,
  blockerText,
  buildEdits,
  changedLines,
  editSignature,
  normalizeQuantity,
  serverMessage,
} from "./amendment"

const lines = [
  { id: "line_1", quantity: 2 },
  { id: "line_2", quantity: 1 },
]

describe("order amendment helpers", () => {
  it("only emits edits for quantities that actually change", () => {
    expect(buildEdits(lines, { line_1: 2, line_2: 1 }, {})).toEqual([])
    expect(buildEdits(lines, { line_1: 4, line_2: 1 }, {})).toEqual([
      { kind: "quantity", lineId: "line_1", quantity: 4 },
    ])
  })

  it("emits one removal per removed line and ignores its quantity", () => {
    expect(buildEdits(lines, { line_1: 9, line_2: 1 }, { line_1: true })).toEqual([
      { kind: "remove", lineId: "line_1" },
    ])
  })

  it("normalizes typed quantities into the contract range", () => {
    expect(normalizeQuantity(0)).toBe(1)
    expect(normalizeQuantity(-3)).toBe(1)
    expect(normalizeQuantity(Number.NaN)).toBe(1)
    expect(normalizeQuantity(2.7)).toBe(2)
    expect(normalizeQuantity(5_000_000)).toBe(1_000_000)
  })

  it("gives the same signature regardless of edit order", () => {
    const left = editSignature([
      { kind: "quantity", lineId: "line_2", quantity: 3 },
      { kind: "remove", lineId: "line_1" },
    ])
    const right = editSignature([
      { kind: "remove", lineId: "line_1" },
      { kind: "quantity", lineId: "line_2", quantity: 3 },
    ])
    expect(left).toBe(right)
    expect(editSignature([{ kind: "quantity", lineId: "line_2", quantity: 4 }])).not.toBe(
      editSignature([{ kind: "quantity", lineId: "line_2", quantity: 3 }]),
    )
  })

  it("keeps only the changed lines and labels blockers", () => {
    const preview: AmendmentPreview = {
      currency: "USD",
      state: "placed",
      version: 7,
      lines: [
        {
          lineId: "line_1",
          variantId: "var_1",
          name: "Sneaker",
          sku: "SNK-1",
          change: "unchanged",
          before: { quantity: 2, unitPriceNet: 1_000, unitPriceGross: 1_200 },
          after: { quantity: 2, unitPriceNet: 1_000, unitPriceGross: 1_200 },
          beforeAmount: { net: 2_000, tax: 400, gross: 2_400 },
          afterAmount: { net: 2_000, tax: 400, gross: 2_400 },
        },
        {
          lineId: "line_2",
          variantId: "var_2",
          name: "Sock",
          sku: "SCK-1",
          change: "decreased",
          before: { quantity: 1, unitPriceNet: 500, unitPriceGross: 600 },
          after: null,
          beforeAmount: { net: 500, tax: 100, gross: 600 },
          afterAmount: null,
        },
      ],
      totals: {
        before: { net: 2_500, tax: 500, gross: 3_000 },
        after: { net: 2_000, tax: 400, gross: 2_400 },
      },
      stockDelta: [],
      blockers: [],
    }

    expect(changedLines(preview).map((line) => line.name)).toEqual(["Sock"])
    expect(blockerText({ code: "LINE_SHIPPED" })).toBe("A shipped line cannot be changed.")
    expect(blockerText({ code: "BELOW_SHIPPED" })).toBe(
      "The quantity is below the shipped quantity.",
    )
  })

  it("returns the server refusal text verbatim", () => {
    expect(
      serverMessage(new RpcError("CONFLICT", { message: "amendment blocked: LINE_SHIPPED" })),
    ).toBe("amendment blocked: LINE_SHIPPED")
    expect(serverMessage(new RpcError("CONFLICT", { message: "order changed; retry" }))).toBe(
      "order changed; retry",
    )
    expect(serverMessage(new Error("boom"))).toBe("Something went wrong on the server.")
  })
})
