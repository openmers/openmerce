import type { Ctx } from "../../../ctx"
import { DomainError, registerDomainStatus } from "../../../errors"
import type { AuditActor } from "../../audit"

/** Expected payment method admin errors are typed, not values. */
export type PaymentMethodAdminErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const PAYMENT_METHOD_ADMIN_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<PaymentMethodAdminErrorCode, number>
registerDomainStatus(PAYMENT_METHOD_ADMIN_STATUS)

export class PaymentMethodAdminError extends DomainError<PaymentMethodAdminErrorCode> {
  constructor(
    readonly code: PaymentMethodAdminErrorCode,
    message: string,
  ) {
    super(message, PAYMENT_METHOD_ADMIN_STATUS[code])
  }
}

type Json = Record<string, unknown>

/**
 * Fields shared by create and update. `handler_code` and `checker_code` are resolved against the
 * built-in registries; their argument objects must not contain secrets (the vault holds those).
 */
export type PaymentMethodPatch = {
  name?: string
  position?: number
  handlerCode?: string
  handlerArgs?: Json
  checkerCode?: string | null
  checkerArgs?: Json | null
  enabled?: boolean
}

export type CreatePaymentMethodInput = PaymentMethodPatch & {
  /** Externally visible id (unique); there is no `public_id` on payment methods. */
  code: string
  name: string
  handlerCode: string
}

export type UpdatePaymentMethodInput = {
  code: string
  patch: PaymentMethodPatch
}

export type SetPaymentMethodChannelsInput = {
  code: string
  /** Channel `public_id`s; an empty list means the method is offered nowhere. */
  channelIds: readonly string[]
}

/** The part of `Ctx` payment method writes need; the audit actor is derived from it. */
export type PaymentMethodAdminCtx = Pick<
  Ctx,
  "platform" | "channel" | "actor" | "now" | "requestId"
>

export type PaymentMethodDetail = {
  code: string
  name: string
  position: number
  handlerCode: string
  handlerArgs: Json
  checkerCode: string | null
  checkerArgs: Json | null
  enabled: boolean
  channelIds: string[]
  createdAt: number
  updatedAt: number
}

export type PaymentMethodListItem = Omit<PaymentMethodDetail, "channelIds">

/** `audit_log` actor types; anonymous/customer cannot write payment methods, recorded as system. */
export function auditActorOf(ctx: PaymentMethodAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
