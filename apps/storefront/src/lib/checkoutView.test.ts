import { describe, expect, it } from "vitest"
import type { CheckoutErrorCode } from "./checkout"
import { checkoutErrorMessage } from "./checkoutView"

const FALLBACK = "Something went wrong. Please try again."

describe("checkoutErrorMessage", () => {
  const known: Record<CheckoutErrorCode, string> = {
    cart_empty: "Your cart is empty. Add an item before checking out.",
    cart_changed: "Your cart changed. Please review it and try again.",
    email_required: "Enter your email address.",
    address_invalid: "Check the address fields and try again.",
    billing_invalid: "Check the billing address fields and try again.",
    shipping_failed: "Could not save the shipping method.",
    payment_failed: "That payment method is not available right now.",
    terms_required: "Accept the terms to place your order.",
    checkout_failed: "Your order could not be placed. Please try again.",
  }

  it.each(Object.entries(known))("maps %s to its message", (code, message) => {
    expect(checkoutErrorMessage(code)).toBe(message)
  })

  it("returns null when there is no code", () => {
    expect(checkoutErrorMessage(null)).toBeNull()
    expect(checkoutErrorMessage("")).toBeNull()
  })

  it("falls back to a generic line for unknown codes without echoing them", () => {
    expect(checkoutErrorMessage("nope")).toBe(FALLBACK)
    expect(checkoutErrorMessage("<script>")).toBe(FALLBACK)
  })

  it("falls back for Object.prototype keys", () => {
    expect(checkoutErrorMessage("constructor")).toBe(FALLBACK)
    expect(checkoutErrorMessage("toString")).toBe(FALLBACK)
  })
})
