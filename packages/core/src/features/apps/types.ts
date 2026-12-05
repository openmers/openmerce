import type { appInstallations } from "@openmers/db"
import { DomainError, registerDomainStatus } from "../../errors"

// 01-cekirdek-isletme.md `app_installations`: rows stay after uninstall as the audit actor,
// so every lookup that accepts a token requires `status = 'active'`.
export type AppInstallationRow = typeof appInstallations.$inferSelect
export type NewAppInstallation = typeof appInstallations.$inferInsert

export type AppErrorCode =
  | "INVALID_APP"
  | "UNKNOWN_PERMISSION"
  | "APP_NOT_FOUND"
  | "APP_NOT_ACTIVE"
  | "INVALID_APP_SESSION"
  | "INVALID_WEBHOOK_URL"

const APP_STATUS = {
  INVALID_APP: 400,
  UNKNOWN_PERMISSION: 400,
  APP_NOT_FOUND: 404,
  APP_NOT_ACTIVE: 409,
  INVALID_APP_SESSION: 401,
  INVALID_WEBHOOK_URL: 400,
} as const satisfies Record<AppErrorCode, number>
registerDomainStatus(APP_STATUS)

export class AppError extends DomainError<AppErrorCode> {
  constructor(
    readonly code: AppErrorCode,
    message: string,
  ) {
    super(message, APP_STATUS[code])
  }
}
