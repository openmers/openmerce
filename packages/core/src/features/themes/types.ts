import { DomainError, registerDomainStatus } from "../../errors"
import type { AuditActor } from "../audit"

/** Expected theme errors: a stable code and the HTTP status declared in one table. */
export type ThemeErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CONFLICT"
  | "BUILD_NOT_READY"
  | "NO_PREVIOUS_BUILD"

const THEME_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  BUILD_NOT_READY: 409,
  NO_PREVIOUS_BUILD: 409,
} as const satisfies Record<ThemeErrorCode, number>
registerDomainStatus(THEME_STATUS)

export class ThemeError extends DomainError<ThemeErrorCode> {
  constructor(
    readonly code: ThemeErrorCode,
    message: string,
  ) {
    super(message, THEME_STATUS[code])
  }
}

/** Audit actor for theme writes (admin session, or `system` for an automatic publish). */
export type ThemeActor = AuditActor

/** `published_by_admin_id` is empty for an automatic publish on push (§9). */
export function actorAdminId(actor: ThemeActor): number | null {
  return actor.type === "admin" && typeof actor.id === "number" ? actor.id : null
}

export const DEFAULT_THEME_NAME = "Default"
export const DEFAULT_THEME_COMMIT = "builtin"
export const DEFAULT_SHELL_VERSION = "1.0.0"
export const DEFAULT_THEME_OUTPUT = "builtin/default"
/** Settings JSON is a small document; a bigger one is a client bug, not a store config. */
export const MAX_SETTINGS_BYTES = 64 * 1024

/** Wire views carry `public_id`; internal rows stay numeric. */
export type ThemeView = {
  id: string
  name: string
  source: "builtin" | "github"
  status: "active" | "archived"
}

export type ThemeBuildView = {
  id: string
  commitSha: string
  state: "queued" | "building" | "ready" | "failed"
  shellVersion: string
  createdAt: number
}

export type ThemeState = {
  theme: ThemeView | null
  publishedBuild: ThemeBuildView | null
  previousBuild: ThemeBuildView | null
  settings: {
    draft: Record<string, unknown> | null
    published: Record<string, unknown>
    version: number
  }
}

/** A settings document must be a JSON object; arrays and scalars are rejected. */
export function assertSettingsObject(value: unknown, where: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ThemeError("INVALID_INPUT", `${where} must be a JSON object`)
  }
  try {
    const json = JSON.stringify(value)
    if (new TextEncoder().encode(json).length > MAX_SETTINGS_BYTES) {
      throw new ThemeError("INVALID_INPUT", `${where} exceeds ${MAX_SETTINGS_BYTES} bytes`)
    }
  } catch (error) {
    if (error instanceof ThemeError) throw error
    throw new ThemeError("INVALID_INPUT", `${where} could not be serialized to JSON`)
  }
  return value as Record<string, unknown>
}
