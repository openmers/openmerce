import type { Ctx } from "../../ctx"
import { DomainError, registerDomainStatus } from "../../errors"

export type CartErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  /** Cart `version` changed or the cart is not `active`: re-read and retry. */
  | "CART_CHANGED"
  | "PERSONALIZATION_NOT_ALLOWED"
  /** Field-coded personalization error; `field` says which field and why. */
  | "PERSONALIZATION_INVALID"

const CART_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CART_CHANGED: 409,
  PERSONALIZATION_NOT_ALLOWED: 400,
  PERSONALIZATION_INVALID: 400,
} as const satisfies Record<CartErrorCode, number>
registerDomainStatus(CART_STATUS)

/** Expected cart errors are typed errors carrying a `code` (same pattern as catalog). */
export class CartError extends DomainError<CartErrorCode> {
  /** Personalization: field key + sub-code (`REQUIRED`, `MAX_LENGTH`, ...). */
  readonly field?: { key: string; reason: string }

  constructor(
    readonly code: CartErrorCode,
    message: string,
    field?: { key: string; reason: string },
  ) {
    super(message, CART_STATUS[code], field === undefined ? undefined : { field })
    this.field = field
  }
}

/** The `Ctx` slice cart writes need. */
export type CartCtx = Pick<Ctx, "platform" | "now">
