import { describe, expect, it } from "vitest"
import type { CartData, CartTotals } from "../../cart"
import type { LegalPageVersions } from "../../pages"
import { buildSnapshot, legalPolicyVersionFrom } from "./buildSnapshot"

function data(): CartData {
  return {
    cart: {
      id: 1,
      publicId: "crt_0000000000",
      channelId: 1,
      customerId: null,
      companyId: null,
      status: "active",
      currency: "TRY",
      shippingAddress: null,
      billingAddress: null,
      shippingMethodId: null,
      couponCodes: [],
      email: null,
      version: 1,
    },
    lines: [],
    prices: [],
    stock: [],
    promoData: {},
  }
}

function totals(): CartTotals {
  return {
    currency: "TRY",
    lines: [],
    unavailable: [],
    promotions: [],
    adjustments: [],
    shipping: {
      needsShipping: false,
      options: [],
      methodId: null,
      amount: 0,
      discount: 0,
      net: 0,
      tax: 0,
      gross: 0,
    },
    subtotal: 0,
    discount: 0,
    net: 0,
    tax: 0,
    gross: 0,
  }
}

function snapshotFor(legalPages?: LegalPageVersions): Record<string, unknown> {
  return buildSnapshot({ data: data(), totals: totals(), allocation: [], now: 1, legalPages })
}

describe("legalPolicyVersionFrom", () => {
  it("joins role versions in role order and is stable across insertion order", () => {
    const a = legalPolicyVersionFrom({
      terms: { pageId: "pg_1", version: 3 },
      privacy: { pageId: "pg_2", version: 1 },
    })
    const b = legalPolicyVersionFrom({
      privacy: { pageId: "pg_2", version: 1 },
      terms: { pageId: "pg_1", version: 3 },
    })
    expect(a).toBe("privacy:1|terms:3")
    expect(b).toBe(a)
  })

  it("is null when no legal page is assigned", () => {
    expect(legalPolicyVersionFrom({})).toBeNull()
  })
})

describe("buildSnapshot legal policy version", () => {
  it("stores the derived version in the order snapshot", () => {
    const snap = snapshotFor({
      terms: { pageId: "pg_1", version: 3 },
      privacy: { pageId: "pg_2", version: 1 },
    })
    expect(snap.legalPolicyVersion).toBe("privacy:1|terms:3")
    expect(snap.legalPages).toEqual({
      terms: { pageId: "pg_1", version: 3 },
      privacy: { pageId: "pg_2", version: 1 },
    })
  })

  it("changes when a legal page version changes", () => {
    const before = snapshotFor({ terms: { pageId: "pg_1", version: 3 } })
    const after = snapshotFor({ terms: { pageId: "pg_1", version: 4 } })
    expect(before.legalPolicyVersion).toBe("terms:3")
    expect(after.legalPolicyVersion).toBe("terms:4")
  })

  it("is null when there are no legal pages", () => {
    expect(snapshotFor().legalPolicyVersion).toBeNull()
    expect(snapshotFor({}).legalPolicyVersion).toBeNull()
  })
})
