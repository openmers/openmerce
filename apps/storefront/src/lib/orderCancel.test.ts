import { describe, expect, it } from "vitest"
import { toOrderDetailModel } from "./accountOrders"
import { returnErrorMessage, returnStatusMessage } from "./returnForm"

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: "ord_1",
    number: "1001",
    state: "placed",
    paymentStatus: "awaiting",
    fulfillmentStatus: "unfulfilled",
    currency: "USD",
    totalGross: 5000,
    hasPersonalization: false,
    placedAt: 0,
    subtotalNet: 4000,
    taxTotal: 500,
    discountTotal: 100,
    shippingTotal: 600,
    stockException: false,
    lines: [],
    payments: [] as {
      id: string
      amount: number
      currency: string
      state: string
      refunded: number
    }[],
    fulfillments: [],
    ...overrides,
  }
}

const cancellable = (overrides: Record<string, unknown> = {}) =>
  toOrderDetailModel(order(overrides), "en", "en").cancellable

describe("order cancel button", () => {
  it("shows only for an open, unpaid, unshipped order", () => {
    expect(cancellable()).toBe(true)
    expect(cancellable({ state: "cancelled" })).toBe(false)
    expect(cancellable({ paymentStatus: "paid" })).toBe(false)
    expect(cancellable({ fulfillmentStatus: "fulfilled" })).toBe(false)
    const held = { id: "pay_1", amount: 5000, currency: "USD", state: "authorized", refunded: 0 }
    expect(cancellable({ payments: [held] })).toBe(false)
  })

  it("has a notice for both outcomes", () => {
    expect(returnStatusMessage("order_cancelled")).toBe("Your order has been cancelled.")
    expect(returnErrorMessage("cancel_failed")).toContain("can no longer be cancelled")
    expect(returnErrorMessage("constructor")).toMatch(/went wrong/)
  })
})
