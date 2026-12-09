import { describe, expect, it } from "vitest"
import { checkCompatibility, parseVersion, satisfies } from "./checkCompatibility"

const base = { coreVersion: "1.4.2", nodeVersion: "v22.1.0", nodeRange: ">=20.11", apps: [] }

describe("checkCompatibility", () => {
  it("passes a compatible setup", () => {
    expect(
      checkCompatibility({ ...base, apps: [{ name: "reviews", compatibility: "^1.2.0" }] }),
    ).toEqual({
      ok: true,
      problems: [],
    })
  })

  it("reports a low Node, an incompatible app and unreadable input", () => {
    const r = checkCompatibility({
      ...base,
      nodeVersion: "18.0.0",
      apps: [
        { name: "a", compatibility: ">=2.0.0" },
        { name: "b", compatibility: "banana" },
      ],
    })
    expect(r.ok).toBe(false)
    expect(r.problems).toHaveLength(3)
    expect(checkCompatibility({ ...base, coreVersion: "x" }).ok).toBe(false)
  })
})

describe("satisfies", () => {
  it("handles comparator edges and caret", () => {
    const v = parseVersion("1.4.2")!
    expect(satisfies(v, ">=1.4.2")).toBe(true)
    expect(satisfies(v, ">1.4.2")).toBe(false)
    expect(satisfies(v, ">=1.0 <2")).toBe(true)
    expect(satisfies(v, "^1.5.0")).toBe(false)
    expect(satisfies(v, "^2.0.0")).toBe(false)
    expect(satisfies(parseVersion("0.2.5")!, "^0.2.1")).toBe(true)
    expect(satisfies(parseVersion("0.3.0")!, "^0.2.1")).toBe(false)
  })
})
