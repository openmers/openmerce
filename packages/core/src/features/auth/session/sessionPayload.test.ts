import { describe, expect, it } from "vitest"
import { segmentKey } from "../../../ctx"
import { type SessionSource, sessionPayload, sessionSegmentInput } from "./sessionPayload"

const SOURCE: SessionSource = {
  id: 4,
  userId: 9,
  customerId: 7,
  customerPublicId: "cus_0000000001",
  groupIds: [2, 5],
  activeCompanyId: 3,
  companyRole: "buyer",
  priceListIds: [11, 12],
  sessionVersion: 6,
  expiresAt: 1_800_000_000_000,
}

describe("sessionPayload", () => {
  it("maps the session row to the payload", () => {
    expect(sessionPayload(SOURCE)).toEqual({
      sessionId: 4,
      customerId: 7,
      customerPublicId: "cus_0000000001",
      userId: 9,
      groupIds: [2, 5],
      activeCompanyId: 3,
      companyRole: "buyer",
      priceListIds: [11, 12],
      version: 6,
      expiresAt: 1_800_000_000_000,
    })
  })

  it("copies the arrays instead of sharing them with the row", () => {
    const groups = [2, 5]
    const priceLists = [11, 12]
    const payload = sessionPayload({ ...SOURCE, groupIds: groups, priceListIds: priceLists })
    groups.push(8)
    priceLists.push(13)
    expect(payload.groupIds).toEqual([2, 5])
    expect(payload.priceListIds).toEqual([11, 12])
  })

  it("allows a customer without an active company", () => {
    const payload = sessionPayload({ ...SOURCE, activeCompanyId: null, companyRole: null })
    expect(payload.activeCompanyId).toBeNull()
    expect(payload.companyRole).toBeNull()
  })
})

describe("sessionSegmentInput", () => {
  it("combines the session price lists with the request's channel/lang/currency", () => {
    const payload = sessionPayload(SOURCE)
    const input = sessionSegmentInput(payload, {
      channel: "chn_0000000001",
      lang: "TR",
      currency: "usd",
    })
    expect(input).toEqual({
      channel: "chn_0000000001",
      lang: "TR",
      currency: "usd",
      priceListIds: [11, 12],
    })
    // Same shape `buildCtx` feeds to `segmentKey`.
    expect(segmentKey(input)).toBe("chn_0000000001|tr|USD|11,12")
  })
})
