import { describe, expect, it } from "vitest"
import { type LegalPolicy, policyTr } from "../../../../config/legal-policy"
import { computeWindow, DAY_MS, type WithdrawalLineFacts } from "./computeWindow"

const policy: LegalPolicy = policyTr
const delivered = 1_000_000
const line = (over: Partial<WithdrawalLineFacts> = {}): WithdrawalLineFacts => ({
  orderLineId: 1,
  quantity: 1,
  withdrawalExempt: false,
  customized: false,
  digitalEntitlementUsed: false,
  ...over,
})

describe("computeWindow", () => {
  it("no delivery means the window is not closed and has no close time", () => {
    const w = computeWindow({ policy, deliveredAt: null, now: delivered, lines: [line()] })
    expect(w.open).toBe(true)
    expect(w.closesAt).toBeNull()
    expect(w.selectableLines).toHaveLength(1)
  })

  it("closes after the policy window from delivery", () => {
    const inside = computeWindow({
      policy,
      deliveredAt: delivered,
      now: delivered + policy.withdrawalWindowDays * DAY_MS,
      lines: [line()],
    })
    expect(inside.open).toBe(true)
    const after = computeWindow({
      policy,
      deliveredAt: delivered,
      now: delivered + policy.withdrawalWindowDays * DAY_MS + 1,
      lines: [line()],
    })
    expect(after.open).toBe(false)
    expect(after.closesAt).toBe(delivered + policy.withdrawalWindowDays * DAY_MS)
  })

  it("exempt and excepted lines are not selectable", () => {
    const w = computeWindow({
      policy,
      deliveredAt: delivered,
      now: delivered,
      lines: [
        line(),
        line({ orderLineId: 2, withdrawalExempt: true }),
        line({ orderLineId: 3, customized: true }),
        line({ orderLineId: 4, digitalEntitlementUsed: true }),
      ],
    })
    expect(w.selectableLines.map((l) => l.orderLineId)).toEqual([1])
  })

  it("policy exceptions can be turned off", () => {
    const lenient: LegalPolicy = {
      ...policy,
      customizedGoodsExempt: false,
      digitalAfterStartExempt: false,
    }
    const w = computeWindow({
      policy: lenient,
      deliveredAt: delivered,
      now: delivered,
      lines: [
        line({ orderLineId: 3, customized: true }),
        line({ orderLineId: 4, digitalEntitlementUsed: true }),
      ],
    })
    expect(w.selectableLines.map((l) => l.orderLineId)).toEqual([3, 4])
  })
})
