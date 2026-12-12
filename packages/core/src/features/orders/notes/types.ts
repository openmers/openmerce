import type { CtxActor } from "../../../ctx"
import { DomainError, registerDomainStatus } from "../../../errors"
import type { Platform } from "../../../platform"

/** The author may edit for 15 minutes (`02-ticaret` §8, order_notes). */
export const NOTE_EDIT_WINDOW_MS = 15 * 60_000

/** `internal`: admin-only note; `customer`: typed by the buyer at checkout. */
export type OrderNoteVisibility = "internal" | "customer"

export type OrderNoteView = {
  id: number
  body: string
  visibility: OrderNoteVisibility
  pinned: boolean
  authorId: number
  authorName: string
  createdAt: number
  editedAt: number | null
}

export type OrderNoteErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "FORBIDDEN" | "EDIT_WINDOW_EXPIRED"

const NOTE_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  EDIT_WINDOW_EXPIRED: 409,
} as const satisfies Record<OrderNoteErrorCode, number>
registerDomainStatus(NOTE_STATUS)

/** Expected note errors carry a stable `code` (same pattern as orders/fulfillment). */
export class OrderNoteError extends DomainError<OrderNoteErrorCode> {
  constructor(
    readonly code: OrderNoteErrorCode,
    message: string,
  ) {
    super(message, NOTE_STATUS[code])
  }
}

/** The `Ctx` part of note writes: channel-scoped, audited like the other admin writes. */
export type OrderNoteCtx = {
  platform: Pick<Platform, "atomic" | "batch" | "db">
  now: number
  actor: CtxActor
  requestId: string
  channelId: number
}
