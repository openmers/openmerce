import { describe, expect, it } from "vitest"
import {
  type FilterNode,
  inheritedAncestorIds,
  MAX_FILTER_DEPTH,
  resolveFilters,
} from "./resolveFilters"

function node(
  id: number,
  parentId: number | null,
  inheritFilters: boolean,
  codes: string[],
): FilterNode {
  return { id, parentId, inheritFilters, filters: codes.map((code) => ({ code, args: {} })) }
}

function tree(...nodes: FilterNode[]): Map<number, FilterNode> {
  return new Map(nodes.map((entry) => [entry.id, entry]))
}

const codesOf = (byId: Map<number, FilterNode>, id: number) =>
  resolveFilters(byId.get(id) as FilterNode, byId).map((filter) => filter.code)

describe("resolveFilters", () => {
  it("chains own and inherited filters down the tree", () => {
    const byId = tree(
      node(1, null, true, ["root"]),
      node(2, 1, true, ["mid"]),
      node(3, 2, true, ["leaf"]),
    )
    expect(codesOf(byId, 3)).toEqual(["leaf", "mid", "root"])
    expect(inheritedAncestorIds(byId.get(3) as FilterNode, byId)).toEqual([2, 1])
  })

  it("stops at the collection that turns inheritance off", () => {
    const byId = tree(
      node(1, null, true, ["root"]),
      node(2, 1, false, ["mid"]),
      node(3, 2, true, ["leaf"]),
    )
    expect(codesOf(byId, 3)).toEqual(["leaf", "mid"])
    expect(inheritedAncestorIds(byId.get(3) as FilterNode, byId)).toEqual([2])
  })

  it("applies only own filters when the collection itself does not inherit", () => {
    const byId = tree(node(1, null, true, ["root"]), node(2, 1, false, ["leaf"]))
    expect(codesOf(byId, 2)).toEqual(["leaf"])
    expect(inheritedAncestorIds(byId.get(2) as FilterNode, byId)).toEqual([])
  })

  it("guards cycles and caps the chain depth", () => {
    const cycle = tree(node(1, 2, true, ["a"]), node(2, 1, true, ["b"]))
    expect(codesOf(cycle, 1)).toEqual(["a", "b"])

    const deep = tree(
      node(1, null, true, ["d1"]),
      node(2, 1, true, ["d2"]),
      node(3, 2, true, ["d3"]),
      node(4, 3, true, ["d4"]),
    )
    const resolved = codesOf(deep, 4)
    expect(resolved).toEqual(["d4", "d3", "d2"])
    expect(resolved.length).toBeLessThanOrEqual(MAX_FILTER_DEPTH)
  })
})
