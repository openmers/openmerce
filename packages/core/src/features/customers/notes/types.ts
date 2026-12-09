import type { CtxActor } from "../../../ctx"
import { DomainError, registerDomainStatus } from "../../../errors"
import type { Platform } from "../../../platform"

/** The author may edit for 15 minutes (same rule as order notes). */
export const CUSTOMER_NOTE_EDIT_WINDOW_MS = 15 * 60_000

export type CustomerNoteView = {
  id: number
  body: string
  pinned: boolean
  authorId: number
  authorName: string
  createdAt: number
  editedAt: number | null
}

export type CustomerNoteErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "EDIT_WINDOW_EXPIRED"
  | "CONFLICT"

const NOTE_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  EDIT_WINDOW_EXPIRED: 409,
  CONFLICT: 409,
} as const satisfies Record<CustomerNoteErrorCode, number>
registerDomainStatus(NOTE_STATUS)

/** Expected note errors carry a stable `code` (same pattern as order notes). */
export class CustomerNoteError extends DomainError<CustomerNoteErrorCode> {
  constructor(
    readonly code: CustomerNoteErrorCode,
    message: string,
  ) {
    super(message, NOTE_STATUS[code])
  }
}

/** The `Ctx` part of note writes: channel-scoped, audited like the other admin writes. */
export type CustomerNoteCtx = {
  platform: Pick<Platform, "atomic" | "batch" | "db">
  now: number
  actor: CtxActor
  requestId: string
  channelId: number
}
