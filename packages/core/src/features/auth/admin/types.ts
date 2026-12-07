import { DomainError, registerDomainStatus } from "../../../errors"
import type { Platform } from "../../../platform"
import type { AdminActor } from "../session/loadAdminActor"

/** Expected role/admin management errors; the two trigger codes come from migration 0026. */
export type AdminAccessErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FORBIDDEN"
  | "SYSTEM_ROLE"
  | "SUPERADMIN_PROTECTED"
  | "LAST_SUPERADMIN"

const ADMIN_ACCESS_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  FORBIDDEN: 403,
  SYSTEM_ROLE: 409,
  SUPERADMIN_PROTECTED: 409,
  LAST_SUPERADMIN: 409,
} as const satisfies Record<AdminAccessErrorCode, number>
registerDomainStatus(ADMIN_ACCESS_STATUS)

export class AdminAccessError extends DomainError<AdminAccessErrorCode> {
  constructor(
    readonly code: AdminAccessErrorCode,
    message: string,
  ) {
    super(message, ADMIN_ACCESS_STATUS[code])
  }
}

/** Role and admin writes: the signed-in admin's id and every assignment (escalation checks). */
export type AdminAccessCtx = {
  platform: Pick<Platform, "db" | "atomic">
  actor: Pick<AdminActor, "id" | "assignments">
  now: number
  requestId?: string
}

export type RoleItem = {
  publicId: string
  code: string
  name: string
  description: string | null
  isSystem: boolean
  /** Stored rows; `SuperAdmin` stores none and resolves to every registered permission. */
  permissions: string[]
  assignmentCount: number
  createdAt: number
  updatedAt: number
}

/** `channelId` is the channel `public_id`; `null` = every channel. */
export type AssignmentRef = { roleId: string; channelId: string | null }

export type AdminAssignment = AssignmentRef & { roleCode: string }

export type AdminItem = {
  publicId: string
  name: string
  email: string
  status: "invited" | "active" | "suspended"
  assignments: AdminAssignment[]
  createdAt: number
}

/** An assignment resolved to internal ids, ready to insert. */
export type ResolvedGrant = { roleId: number; channelId: number | null }
