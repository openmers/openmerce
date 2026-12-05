import { DomainError, registerDomainStatus } from "../../errors"

export type CheckoutErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  /** Cart `version` changed or cart not `active`: recalculate. */
  | "CART_CHANGED"
  /** At least one line was short; nothing was written. */
  | "INSUFFICIENT_STOCK"
  /** A limited promotion/coupon ran out (global or per-customer limit). */
  | "COUPON_EXHAUSTED"
  /** Settlement payment amount or currency differs from the reservation snapshot. */
  | "PAYMENT_MISMATCH"
  /** Reservation state moved under a settlement twice in a row; retry later. */
  | "CONFLICT"

const CHECKOUT_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CART_CHANGED: 409,
  INSUFFICIENT_STOCK: 409,
  COUPON_EXHAUSTED: 409,
  PAYMENT_MISMATCH: 409,
  CONFLICT: 409,
} as const satisfies Record<CheckoutErrorCode, number>
registerDomainStatus(CHECKOUT_STATUS)

/** Expected checkout errors are typed errors carrying a `code` (same pattern as catalog). */
export class CheckoutError extends DomainError<CheckoutErrorCode> {
  constructor(
    readonly code: CheckoutErrorCode,
    message: string,
  ) {
    super(message, CHECKOUT_STATUS[code])
  }
}

export const OPEN_RESERVATION_STATUSES = ["active", "payment_pending"] as const
