import type { Ctx } from "../../ctx"
import { DomainError, registerDomainStatus } from "../../errors"
import type { AuditActor } from "../audit"

/** Expected redirect admin errors are typed, not values. */
export type SeoAdminErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const SEO_ADMIN_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<SeoAdminErrorCode, number>
registerDomainStatus(SEO_ADMIN_STATUS)

export class SeoAdminError extends DomainError<SeoAdminErrorCode> {
  constructor(
    readonly code: SeoAdminErrorCode,
    message: string,
  ) {
    super(message, SEO_ADMIN_STATUS[code])
  }
}

export type RedirectStatus = 301 | 302
export type RedirectSource = "manual" | "import" | "auto"

/** The part of `Ctx` redirect writes need; the audit actor is derived from it. */
export type SeoAdminCtx = Pick<Ctx, "platform" | "channel" | "actor" | "now" | "requestId">

export type CreateRedirectInput = {
  fromPath: string
  toPath: string
  status?: RedirectStatus
  source?: RedirectSource
}

export type RedirectListItem = {
  fromPath: string
  toPath: string
  status: RedirectStatus
  source: RedirectSource
  hits: number
  createdAt: number
  updatedAt: number
}

export type ImportRedirectInput = {
  fromPath: string
  toPath: string
  status?: RedirectStatus
}

export type ImportRedirectResult = {
  index: number
  fromPath: string
  status: "created" | "skipped"
  reason?: string
}

export type ImportRedirectsResult = {
  items: ImportRedirectResult[]
  created: number
  skipped: number
}

export const REDIRECT_IMPORT_MAX = 1000

/** `audit_log` actor types; anonymous/customer cannot write redirects, recorded as system. */
export function auditActorOf(ctx: SeoAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
