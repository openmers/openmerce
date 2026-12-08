import type { CtxActor } from "../../ctx"
import { DomainError, registerDomainStatus } from "../../errors"
import type { Platform } from "../../platform"

export type FulfillmentState = "pending" | "shipped" | "delivered" | "cancelled"

export type FulfillmentErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "NOT_FULFILLABLE" | "CONFLICT"

const FULFILLMENT_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  NOT_FULFILLABLE: 409,
  CONFLICT: 409,
} as const satisfies Record<FulfillmentErrorCode, number>
registerDomainStatus(FULFILLMENT_STATUS)

/** Expected fulfillment errors carry a stable `code` (same pattern as orders/stock). */
export class FulfillmentError extends DomainError<FulfillmentErrorCode> {
  constructor(
    readonly code: FulfillmentErrorCode,
    message: string,
  ) {
    super(message, FULFILLMENT_STATUS[code])
  }
}

/** The `Ctx` part of fulfillment writes: channel-scoped, audited like the other admin writes. */
export type FulfillmentCtx = {
  platform: Pick<Platform, "atomic" | "batch" | "db">
  now: number
  actor: CtxActor
  requestId: string
  channelId: number
}
