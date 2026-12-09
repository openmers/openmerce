import { describe, expect, it } from "vitest"
import { evaluateAlerts } from "./evaluateAlerts"
import { DEFAULT_ALERT_RULES } from "./rules"

describe("evaluateAlerts", () => {
  it("fires nothing without metrics", () => {
    expect(evaluateAlerts({})).toEqual([])
  })

  it("is strict on both sides of every default threshold", () => {
    for (const rule of DEFAULT_ALERT_RULES) {
      expect(evaluateAlerts({ [rule.metric]: rule.above })).toEqual([])
      const fired = evaluateAlerts({ [rule.metric]: rule.above + 1 })
      expect(fired.map((a) => a.code)).toEqual([rule.code])
    }
  })

  it("ignores non-finite values and accepts custom rules", () => {
    expect(evaluateAlerts({ backupLagMinutes: Number.NaN })).toEqual([])
    const rules = [{ code: "x", metric: "backupLagMinutes", above: 1, severity: "info" }] as const
    expect(evaluateAlerts({ backupLagMinutes: 2 }, rules)[0]?.code).toBe("x")
  })
})
