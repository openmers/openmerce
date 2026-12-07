import type { Ctx } from "../../../ctx"
import { DomainError, registerDomainStatus } from "../../../errors"
import type { AuditActor } from "../../audit"

/** Expected promotion admin errors are typed, not values. */
export type PromotionAdminErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const PROMOTION_ADMIN_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<PromotionAdminErrorCode, number>
registerDomainStatus(PROMOTION_ADMIN_STATUS)

export class PromotionAdminError extends DomainError<PromotionAdminErrorCode> {
  constructor(
    readonly code: PromotionAdminErrorCode,
    message: string,
  ) {
    super(message, PROMOTION_ADMIN_STATUS[code])
  }
}

/** A rule after validation: the registry accepted the code and its arguments. */
export type PromotionRule = { code: string; args: Record<string, unknown> }

/** A rule as written: the code is resolved against the operation registries later. */
export type PromotionRuleInput = { code: string; args?: Record<string, unknown> }

export type PromotionPatch = {
  name?: string
  startsAt?: number | null
  endsAt?: number | null
  enabled?: boolean
  priority?: number
  couponCode?: string | null
  usageLimit?: number | null
  perCustomerLimit?: number | null
  conditions?: readonly PromotionRuleInput[]
  actions?: readonly PromotionRuleInput[]
  stackable?: boolean
  applyToContract?: boolean
}

export type CreatePromotionInput = PromotionPatch & {
  name: string
  /** Generated with the `prm_` prefix when omitted. */
  publicId?: string
}

export type UpdatePromotionInput = {
  publicId: string
  /** The version the client saw; a concurrent write returns `CONFLICT`. */
  version: number
  patch: PromotionPatch
}

export type SetPromotionChannelsInput = {
  publicId: string
  /** Channel `public_id`s; an empty list means the promotion runs on no channel. */
  channelIds: readonly string[]
}

/** The part of `Ctx` promotion writes need; the audit actor is derived from it. */
export type PromotionAdminCtx = Pick<Ctx, "platform" | "channel" | "actor" | "now" | "requestId">

export type PromotionDetail = {
  publicId: string
  name: string
  version: number
  startsAt: number | null
  endsAt: number | null
  enabled: boolean
  priority: number
  couponCode: string | null
  usageLimit: number | null
  perCustomerLimit: number | null
  used: number
  conditions: PromotionRule[]
  actions: PromotionRule[]
  stackable: boolean
  applyToContract: boolean
  channelIds: string[]
  createdAt: number
  updatedAt: number
}

export type PromotionListItem = Omit<PromotionDetail, "conditions" | "actions" | "channelIds">

/** `audit_log` actor types; anonymous/customer cannot write promotions, recorded as system. */
export function auditActorOf(ctx: PromotionAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
