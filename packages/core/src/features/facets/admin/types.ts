import type { Ctx } from "../../../ctx"
import { DomainError, registerDomainStatus } from "../../../errors"
import type { AuditActor } from "../../audit"

/** Expected facet admin errors are typed, not values. */
export type FacetAdminErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const FACET_ADMIN_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<FacetAdminErrorCode, number>
registerDomainStatus(FACET_ADMIN_STATUS)

export class FacetAdminError extends DomainError<FacetAdminErrorCode> {
  constructor(
    readonly code: FacetAdminErrorCode,
    message: string,
  ) {
    super(message, FACET_ADMIN_STATUS[code])
  }
}

export type FacetTranslationInput = { lang: string; name: string }
export type FacetTranslation = { lang: string; name: string }

export type FacetPatch = {
  code?: string
  private?: boolean
  /** Full replacement of the translation set; an empty list is rejected. */
  translations?: readonly FacetTranslationInput[]
}

export type CreateFacetInput = {
  code: string
  private?: boolean
  translations: readonly FacetTranslationInput[]
}

export type UpdateFacetInput = {
  code: string
  patch: FacetPatch
}

export type SetFacetChannelsInput = {
  code: string
  /** Channel `public_id`s; an empty list means the facet is visible nowhere. */
  channelIds: readonly string[]
}

export type FacetValuePatch = {
  code?: string
  translations?: readonly FacetTranslationInput[]
}

export type CreateFacetValueInput = {
  facetCode: string
  code: string
  translations: readonly FacetTranslationInput[]
}

export type UpdateFacetValueInput = {
  facetCode: string
  code: string
  patch: FacetValuePatch
}

export type SetFacetValueChannelsInput = {
  facetCode: string
  code: string
  /** Channel `public_id`s; an empty list means the value is visible nowhere. */
  channelIds: readonly string[]
}

/** The part of `Ctx` facet writes need; the audit actor is derived from it. */
export type FacetAdminCtx = Pick<Ctx, "platform" | "channel" | "actor" | "now" | "requestId">

export type FacetValueDetail = {
  code: string
  translations: FacetTranslation[]
  channelIds: string[]
  createdAt: number
  updatedAt: number
}

export type FacetDetail = {
  code: string
  private: boolean
  translations: FacetTranslation[]
  channelIds: string[]
  values: FacetValueDetail[]
  createdAt: number
  updatedAt: number
}

export type FacetListItem = {
  code: string
  private: boolean
  createdAt: number
  updatedAt: number
}

/** `audit_log` actor types; anonymous/customer cannot write facets, recorded as system. */
export function auditActorOf(ctx: FacetAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
