import type { Ctx } from "../../../ctx"
import { DomainError, registerDomainStatus } from "../../../errors"
import type { AuditActor } from "../../audit"

/** Expected shipping method admin errors are typed, not values. */
export type ShippingMethodAdminErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

const SHIPPING_METHOD_ADMIN_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
} as const satisfies Record<ShippingMethodAdminErrorCode, number>
registerDomainStatus(SHIPPING_METHOD_ADMIN_STATUS)

export class ShippingMethodAdminError extends DomainError<ShippingMethodAdminErrorCode> {
  constructor(
    readonly code: ShippingMethodAdminErrorCode,
    message: string,
  ) {
    super(message, SHIPPING_METHOD_ADMIN_STATUS[code])
  }
}

type Json = Record<string, unknown>

/** Fields shared by create and update; references are `public_id`s, resolved to internal ids. */
export type ShippingMethodInput = {
  name: string
  /** Zone `public_id`; `null`/omitted means the method ships everywhere. */
  zoneId?: string | null
  checkerCode?: string | null
  checkerArgs?: Json | null
  /** Calculator code from `BUILT_IN_CALCULATORS`. */
  calculatorCode: string
  calculatorArgs: Json
  /** Tax category `code` (e.g. `standard`). */
  taxCategoryCode: string
  /** Store pickup `stock_locations.public_id`; `null`/omitted means not pickup. */
  pickupLocationId?: string | null
}

export type CreateShippingMethodInput = ShippingMethodInput & {
  /** Generated with the `shm_` prefix when omitted. */
  publicId?: string
}

export type ShippingMethodPatch = Partial<ShippingMethodInput>

export type UpdateShippingMethodInput = {
  publicId: string
  patch: ShippingMethodPatch
}

export type SetShippingMethodChannelsInput = {
  publicId: string
  /** Channel `public_id`s; an empty list means the method is offered nowhere. */
  channelIds: readonly string[]
}

/** The part of `Ctx` shipping method writes need; the audit actor is derived from it. */
export type ShippingMethodAdminCtx = Pick<
  Ctx,
  "platform" | "channel" | "actor" | "now" | "requestId"
>

export type ShippingMethodDetail = {
  publicId: string
  name: string
  /** Zone `public_id`; `null` = everywhere. */
  zoneId: string | null
  checkerCode: string | null
  checkerArgs: Json | null
  calculatorCode: string
  calculatorArgs: Json
  taxCategoryCode: string
  /** Store pickup location `public_id`; `null` = not pickup. */
  pickupLocationId: string | null
  channelIds: string[]
  createdAt: number
  updatedAt: number
}

export type ShippingMethodListItem = Omit<ShippingMethodDetail, "channelIds">

/** `audit_log` actor types; anonymous/customer cannot write shipping methods, recorded as system. */
export function auditActorOf(ctx: ShippingMethodAdminCtx): AuditActor {
  const { actor } = ctx
  if (actor.type === "admin" || actor.type === "app" || actor.type === "apiKey") {
    return { type: actor.type, id: actor.id }
  }
  return { type: "system" }
}
