import type { Ctx } from "../../ctx"
import { DomainError, registerDomainStatus } from "../../errors"

/** Expected customer errors carry a `code` (mapped to HTTP status in the API layer). */
export type CustomerErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "LEGAL_HOLD"
  | "LIMIT_EXCEEDED"
  | "SAME_CUSTOMER"
  | "CUSTOMER_ANONYMIZED"
  | "CUSTOMER_MERGED"
  | "ANONYMIZE_BLOCKED"

const CUSTOMER_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  LEGAL_HOLD: 409,
  LIMIT_EXCEEDED: 409,
  SAME_CUSTOMER: 409,
  CUSTOMER_ANONYMIZED: 409,
  CUSTOMER_MERGED: 409,
  ANONYMIZE_BLOCKED: 409,
} as const satisfies Record<CustomerErrorCode, number>
registerDomainStatus(CUSTOMER_STATUS)

export class CustomerError extends DomainError<CustomerErrorCode> {
  constructor(
    readonly code: CustomerErrorCode,
    message: string,
    data?: Record<string, unknown>,
  ) {
    super(message, CUSTOMER_STATUS[code], data)
  }
}

/** The part of `Ctx` customer writes need. */
export type CustomersCtx = Pick<Ctx, "platform" | "now" | "requestId">

/** Manual group writes come from the admin side; the actor goes to the audit row. */
export type CustomerAdminCtx = CustomersCtx & Pick<Ctx, "actor">
