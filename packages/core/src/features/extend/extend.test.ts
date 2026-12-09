import { describe, expect, it } from "vitest"
import { buildRegistry, DuplicateOperationCode } from "./buildRegistry"
import { OperationTimeout, withTimeout } from "./withTimeout"

describe("buildRegistry", () => {
  it("groups by kind and rejects a repeated code within a kind", () => {
    const r = buildRegistry([
      { kind: "shipping", code: "a" },
      { kind: "tax", code: "a" },
    ])
    expect(r.get("tax")?.get("a")?.kind).toBe("tax")
    expect(() =>
      buildRegistry([
        { kind: "tax", code: "a" },
        { kind: "tax", code: "a" },
      ]),
    ).toThrow(DuplicateOperationCode)
  })
})

describe("withTimeout", () => {
  const never = () => new Promise<number>(() => {})
  const fire = (fn: () => void) => {
    queueMicrotask(fn)
    return () => {}
  }

  it("returns the fallback on timeout and throws without one", async () => {
    expect(await withTimeout(never, { ms: 5, fallback: () => 7, setTimer: fire })).toBe(7)
    await expect(withTimeout(never, { ms: 5, setTimer: fire })).rejects.toBeInstanceOf(
      OperationTimeout,
    )
  })

  it("passes the result through and clears the timer", async () => {
    let cleared = false
    const timer = () => () => {
      cleared = true
    }
    expect(await withTimeout(async () => 1, { ms: 5, setTimer: timer })).toBe(1)
    expect(cleared).toBe(true)
  })
})
