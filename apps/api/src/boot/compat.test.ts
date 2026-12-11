import { describe, expect, it, vi } from "vitest"
import {
  compatibilityInput,
  MINIMUM_NODE_RANGE,
  runBootCompatibilityCheck,
  warnCompatibilityProblems,
} from "./compat"

describe("compatibilityInput", () => {
  it("builds from the package version, this Node and the minimum range", () => {
    const input = compatibilityInput([{ name: "reviews", compatibility: "^1.0.0" }])
    expect(input.nodeVersion).toBe(process.versions.node)
    expect(input.nodeRange).toBe(MINIMUM_NODE_RANGE)
    expect(input.apps).toEqual([{ name: "reviews", compatibility: "^1.0.0" }])
  })
})

describe("boot compatibility", () => {
  it("warns once per problem and never blocks", () => {
    const warn = vi.fn()
    const result = runBootCompatibilityCheck(
      [{ name: "future-app", compatibility: ">=9.0.0" }],
      warn,
    )
    expect(result.ok).toBe(false)
    expect(result.problems).toHaveLength(1)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("compatibility warning: app future-app"),
    )
  })

  it("is silent when every input is compatible", () => {
    const warn = vi.fn()
    const result = runBootCompatibilityCheck([], warn)
    expect(result.ok).toBe(true)
    expect(warn).not.toHaveBeenCalled()
  })
})

describe("warnCompatibilityProblems", () => {
  it("prints each problem on its own line", () => {
    const warn = vi.fn()
    warnCompatibilityProblems({ ok: false, problems: ["one", "two"] }, warn)
    expect(warn.mock.calls).toEqual([
      ["compatibility warning: one"],
      ["compatibility warning: two"],
    ])
  })
})
