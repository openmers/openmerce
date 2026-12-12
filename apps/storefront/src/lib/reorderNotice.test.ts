import { describe, expect, it } from "vitest"
import { cartErrorMessage, reorderNotice } from "./cartView"

const notice = (query: string) => reorderNotice(new URLSearchParams(query))

describe("reorderNotice", () => {
  it("reports a count and never echoes text from the URL", () => {
    expect(notice("skipped=2")).toBeNull()
    expect(notice("reordered=1")).toBe("Items from your order were added to your cart.")
    expect(notice("reordered=1&skipped=1")).toBe(
      "1 item from your order could not be added to your cart.",
    )
    expect(notice("reordered=1&skipped=3")).toContain("3 items")
    expect(notice("reordered=1&skipped=Call%20this%20number")).not.toContain("Call")
  })
})

describe("cartErrorMessage", () => {
  it("maps known codes and gives inherited keys the generic line", () => {
    expect(cartErrorMessage("coupon_failed")).toContain("coupon")
    expect(cartErrorMessage("constructor")).toBe("Something went wrong. Please try again.")
    expect(cartErrorMessage("toString")).toBe("Something went wrong. Please try again.")
  })
})
