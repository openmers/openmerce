import { PAYMENT_HANDLERS } from "@openmers/core"
import { expect, it } from "vitest"
import { isFakePaymentEnabled, registerFakePaymentHandler } from "./fakePayment"

it("does not register the fake handler outside development", () => {
  expect(isFakePaymentEnabled("production")).toBe(false)
  expect(registerFakePaymentHandler("production")).toBe(false)
  expect(PAYMENT_HANDLERS.has("fake")).toBe(false)
})
