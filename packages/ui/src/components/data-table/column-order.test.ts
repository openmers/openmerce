import { describe, expect, it } from "vitest"
import { moveColumnKey, normalizeColumnOrder, PINNED_COLUMNS } from "./column-order"

const order = ["select", "name", "status", "featured", "action"]

describe("normalizeColumnOrder", () => {
  it("keeps known keys in the stored order and appends missing ones", () => {
    expect(normalizeColumnOrder(["a", "b", "c"], ["c", "a"])).toEqual(["c", "a", "b"])
  })

  it("drops unknown and duplicate keys", () => {
    expect(normalizeColumnOrder(["a", "b"], ["a", "x", "a", "b"])).toEqual(["a", "b"])
  })

  it("falls back to the natural order for an empty stored order", () => {
    expect(normalizeColumnOrder(["a", "b"], [])).toEqual(["a", "b"])
  })
})

describe("moveColumnKey", () => {
  it("moves a column down to an absolute index", () => {
    expect(moveColumnKey(order, "name", 2)).toEqual([
      "select",
      "status",
      "name",
      "featured",
      "action",
    ])
  })

  it("moves a column up to an absolute index", () => {
    expect(moveColumnKey(order, "featured", 1)).toEqual([
      "select",
      "featured",
      "name",
      "status",
      "action",
    ])
  })

  it("keeps pinned columns at their index", () => {
    const down = moveColumnKey(order, "name", 4)
    expect(down).toEqual(["select", "status", "featured", "name", "action"])
    expect(moveColumnKey(order, "name", 0)).toEqual(order)
    expect(down.indexOf("select")).toBe(0)
    expect(down.indexOf("action")).toBe(4)
    expect(PINNED_COLUMNS).toEqual(["select", "action"])
  })

  it("ignores unknown keys and leaves the input untouched", () => {
    const frozen = Object.freeze([...order])
    const next = moveColumnKey(frozen, "missing", 0)
    expect(next).toEqual(order)
    expect(next).not.toBe(frozen)
  })

  it("clamps out-of-range indexes", () => {
    expect(moveColumnKey(order, "name", -5)).toEqual(order)
    expect(moveColumnKey(order, "name", 99)).toEqual([
      "select",
      "status",
      "featured",
      "name",
      "action",
    ])
  })

  it("accepts a custom pinned list", () => {
    expect(moveColumnKey(order, "status", 1, ["name"])).toEqual(order)
    expect(moveColumnKey(order, "status", 0, ["name"])).toEqual([
      "status",
      "name",
      "select",
      "featured",
      "action",
    ])
  })
})
