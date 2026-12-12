import { DomainError, registerDomainStatus } from "../../errors"

export type PaymentErrorCode =
  | "INVALID_INPUT"
  /** Method not installed/enabled (webhook route answers 404) or unknown payment/refund. */
  | "NOT_FOUND"
  /** Signature missing or wrong; nothing was written. */
  | "INVALID_SIGNATURE"
  /** Paid amount or currency differs from the reservation snapshot (review queue). */
  | "AMOUNT_MISMATCH"
  /** Event kind the core does not know; the provider should retry. */
  | "UNKNOWN_EVENT"
  /** Refund event arrived before its payment row; the provider should retry. */
  | "PAYMENT_NOT_FOUND"
  /** Refunds would exceed the payment amount. */
  | "REFUND_EXCEEDS"
  /** The handler has no such capability (e.g. no `refund`). */
  | "NOT_SUPPORTED"
  /** Refund event arrived while an admin refund is in flight; the provider should retry. */
  | "REFUND_IN_FLIGHT"

const RETRYABLE: ReadonlySet<PaymentErrorCode> = new Set([
  "UNKNOWN_EVENT",
  "PAYMENT_NOT_FOUND",
  "REFUND_IN_FLIGHT",
])

const PAYMENT_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  INVALID_SIGNATURE: 400,
  AMOUNT_MISMATCH: 409,
  UNKNOWN_EVENT: 500,
  PAYMENT_NOT_FOUND: 500,
  REFUND_EXCEEDS: 409,
  NOT_SUPPORTED: 409,
  REFUND_IN_FLIGHT: 500,
} as const satisfies Record<PaymentErrorCode, number>
registerDomainStatus(PAYMENT_STATUS)

/** Expected payment errors; `retryable` maps to a 5xx so the provider delivers again (06 §3). */
export class PaymentError extends DomainError<PaymentErrorCode> {
  readonly retryable: boolean
  constructor(
    readonly code: PaymentErrorCode,
    message: string,
  ) {
    super(message, PAYMENT_STATUS[code])
    this.retryable = RETRYABLE.has(code)
  }
}
