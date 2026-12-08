import type { CtxActor } from "../../../ctx"
import { DomainError, registerDomainStatus } from "../../../errors"
import type { Platform } from "../../../platform"

export type ReturnState = "requested" | "approved" | "received" | "rejected"

export type ReturnShipmentStatus = "awaiting" | "shipped" | "delivered"

export type ReturnKind = "withdrawal" | "other"

export type NoticeChannel = "form" | "email" | "written"

export type ReturnErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "WINDOW_CLOSED"
  | "CUSTOMER_RETURNS_DISABLED"

const RETURN_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  WINDOW_CLOSED: 409,
  CUSTOMER_RETURNS_DISABLED: 403,
} as const satisfies Record<ReturnErrorCode, number>
registerDomainStatus(RETURN_STATUS)

/** Expected return errors carry a stable `code` (same pattern as fulfillment/orders). */
export class ReturnError extends DomainError<ReturnErrorCode> {
  constructor(
    readonly code: ReturnErrorCode,
    message: string,
  ) {
    super(message, RETURN_STATUS[code])
  }
}

/** The `Ctx` part of return writes; channel-scoped and audited like the other admin writes. */
export type ReturnCtx = {
  platform: Pick<Platform, "atomic" | "batch" | "db">
  now: number
  actor: CtxActor
  requestId: string
  channelId: number
}
