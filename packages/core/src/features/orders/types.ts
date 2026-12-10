import type { orderStates } from "@openmers/db"
import { DomainError, registerDomainStatus } from "../../errors"

export type OrderState = (typeof orderStates)[number]

export type OrderErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "INVALID_TRANSITION" | "CONFLICT"

const ORDER_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  INVALID_TRANSITION: 409,
  CONFLICT: 409,
} as const satisfies Record<OrderErrorCode, number>
registerDomainStatus(ORDER_STATUS)

/** Expected order errors are typed errors carrying a `code` (same pattern as checkout). */
export class OrderError extends DomainError<OrderErrorCode> {
  constructor(
    readonly code: OrderErrorCode,
    message: string,
  ) {
    super(message, ORDER_STATUS[code])
  }
}
