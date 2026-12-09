import { expect, it } from "vitest"
import { generateSetupKey, setupKeyMatches } from "./setupKey"

it("generates and compares keys", () => {
  const key = generateSetupKey((n) => new Uint8Array(n).fill(171))
  expect(key).toBe("ab".repeat(32))
  expect(setupKeyMatches(key, key)).toBe(true)
  expect(setupKeyMatches(key, `${key.slice(1)}0`)).toBe(false)
  expect(setupKeyMatches(key, "short")).toBe(false)
  expect(setupKeyMatches("", "")).toBe(false)
})
