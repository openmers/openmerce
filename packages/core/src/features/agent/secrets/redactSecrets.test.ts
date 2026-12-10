import { describe, expect, it } from "vitest"
import { redactSecrets } from "./redactSecrets"

describe("redactSecrets", () => {
  it("masks a machine API key but keeps its short display prefix", () => {
    const raw = `omk_live_${"a1".repeat(24)}`
    expect(redactSecrets(`{"key":"${raw}","display":"omk_live_a1a"}`)).toBe(
      '{"key":"[redacted]","display":"omk_live_a1a"}',
    )
  })
})
