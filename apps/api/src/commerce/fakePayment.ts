import {
  fakePayment,
  fakePaymentArgs,
  PAYMENT_HANDLERS,
  registerPaymentHandler,
} from "@openmers/core"

/** The fake handler is a development aid only; production builds must never expose it. */
export function isFakePaymentEnabled(nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  return nodeEnv === "development"
}

/**
 * Makes admin writes accept `handler_code: "fake"` in development. Outside development this is a
 * no-op, so the handler never enters the production registry.
 */
export function registerFakePaymentHandler(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  if (!isFakePaymentEnabled(nodeEnv)) return false
  if (PAYMENT_HANDLERS.has(fakePayment.code)) return false
  registerPaymentHandler({ handler: fakePayment, args: fakePaymentArgs })
  return true
}
