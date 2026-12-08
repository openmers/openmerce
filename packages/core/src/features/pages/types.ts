import type { Ctx } from "../../ctx"
import { DomainError, registerDomainStatus } from "../../errors"
import type { AuditActor } from "../audit"

/** Expected page admin errors are typed, not values. */
export type PageErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const PAGE_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<PageErrorCode, number>
registerDomainStatus(PAGE_STATUS)

export class PageError extends DomainError<PageErrorCode> {
  constructor(
    readonly code: PageErrorCode,
    message: string,
  ) {
    super(message, PAGE_STATUS[code])
  }
}

export type PageStatus = "draft" | "published"

/** One language row; a missing slug is generated and a given one is normalized. */
export type PageTranslationInput = {
  lang: string
  title: string
  slug?: string
  bodyMd?: string | null
  seoTitle?: string | null
  seoDescription?: string | null
}

export type PageTranslation = {
  lang: string
  title: string
  slug: string
  bodyMd: string
  seoTitle: string | null
  seoDescription: string | null
}

export type PagePatch = {
  status?: PageStatus
  robots?: string | null
}

export type CreatePageInput = {
  publicId?: string
  status?: PageStatus
  robots?: string | null
  translations: readonly PageTranslationInput[]
}

export type UpdatePageInput = {
  publicId: string
  version: number
  translations?: readonly PageTranslationInput[]
  patch: PagePatch
}

export type SetPageChannelsInput = {
  publicId: string
  /** Channel `public_id`s; an empty list means the page is visible nowhere. */
  channelIds: readonly string[]
}

export type PageDetail = {
  publicId: string
  version: number
  status: PageStatus
  robots: string | null
  translations: PageTranslation[]
  channelIds: string[]
  createdAt: number
  updatedAt: number
}

export type PageListItem = {
  publicId: string
  version: number
  status: PageStatus
  title: string
  slug: string
  channelIds: string[]
  createdAt: number
  updatedAt: number
}

/** The part of `Ctx` page writes need; the audit actor is derived from it. */
export type PageAdminCtx = Pick<
  Ctx,
  "platform" | "channel" | "actor" | "now" | "requestId" | "lang"
>

/** `audit_log` actor types; anonymous/customer cannot write pages, recorded as system. */
export function auditActorOf(ctx: PageAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
