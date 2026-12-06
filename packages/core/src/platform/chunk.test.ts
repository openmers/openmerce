import { describe, expect, it } from "vitest"
import { CHUNK, chunked, D1_MAX_PARAMS, inChunks } from "./chunk"

describe("chunked", () => {
  it("splits into full chunks and a shorter tail", () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })

  it("returns no chunk for an empty list and rejects a bad size", () => {
    expect(chunked([])).toEqual([])
    expect(() => chunked([1], 0)).toThrow(RangeError)
    expect(() => chunked([1], 1.5)).toThrow(RangeError)
  })

  it("keeps the safe chunk size below the D1 parameter limit", () => {
    expect(CHUNK).toBeLessThan(D1_MAX_PARAMS)
  })
})

describe("inChunks", () => {
  it("calls fn once per chunk in order and concatenates rows", async () => {
    const input = Array.from({ length: CHUNK + 5 }, (_, i) => i)
    const calls: number[][] = []
    const rows = await inChunks(input, async (chunk) => {
      calls.push(chunk)
      return chunk.map((n) => n * 10)
    })
    expect(calls.map((chunk) => chunk.length)).toEqual([CHUNK, 5])
    expect(rows).toEqual(input.map((n) => n * 10))
  })

  it("does not call fn for an empty list", async () => {
    let calls = 0
    const rows = await inChunks([], async () => {
      calls += 1
      return []
    })
    expect(rows).toEqual([])
    expect(calls).toBe(0)
  })
})
