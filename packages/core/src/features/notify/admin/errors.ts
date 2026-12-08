// Admin notification failures: a bad template payload or an unknown type. The API maps these to
// `BAD_REQUEST`/`NOT_FOUND`; the status is declared here so the domain error is self-contained.
import { DomainError } from "../../../errors"

export type NotificationAdminErrorCode = "BAD_REQUEST" | "NOT_FOUND"

const STATUS: Record<NotificationAdminErrorCode, number> = {
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
}

export class NotificationAdminError extends DomainError<NotificationAdminErrorCode> {
  constructor(
    readonly code: NotificationAdminErrorCode,
    message: string,
  ) {
    super(message, STATUS[code])
  }
}
