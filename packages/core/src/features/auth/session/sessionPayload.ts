import type { CtxCompanyRole, SegmentInput } from "../../../ctx"

/** What the session carries for one request (`08-kimlik-dogrulama` §"Oturum"). */
export type SessionPayload = {
  sessionId: number
  customerId: number
  /** Customer public id (`cus_...`), never the internal id, once the payload leaves `core`. */
  customerPublicId: string
  userId: number
  groupIds: number[]
  activeCompanyId: number | null
  companyRole: CtxCompanyRole | null
  /** In priority order; the segment key does not depend on this order. */
  priceListIds: number[]
  /** Copy of `users.session_version` at sign-in; a mismatch rejects the session (item 12.5). */
  version: number
  expiresAt: number
}

/** The fields `sessionPayload` reads (a subset of the `sessions` row plus the customer's public id). */
export type SessionSource = {
  id: number
  userId: number
  customerId: number
  customerPublicId: string
  groupIds: readonly number[]
  activeCompanyId: number | null
  companyRole: CtxCompanyRole | null
  priceListIds: readonly number[]
  sessionVersion: number
  expiresAt: number
}

/** Inputs the channel/request contributes to the segment (channel, language, currency). */
export type SessionSegmentRequest = {
  /** `channel.publicId`, not the internal id. */
  channel: string
  lang: string
  currency: string
}

/**
 * Pure: the `sessions` row (+ customer public id) becomes the cached session payload. Arrays are
 * copied, so a caller mutating the row cannot change a cached payload.
 */
export function sessionPayload(source: SessionSource): SessionPayload {
  return {
    sessionId: source.id,
    customerId: source.customerId,
    customerPublicId: source.customerPublicId,
    userId: source.userId,
    groupIds: [...source.groupIds],
    activeCompanyId: source.activeCompanyId,
    companyRole: source.companyRole,
    priceListIds: [...source.priceListIds],
    version: source.sessionVersion,
    expiresAt: source.expiresAt,
  }
}

/** Pure: session price lists + channel/lang/currency = the segment input (`segmentKey` input, item 8.2). */
export function sessionSegmentInput(
  payload: Pick<SessionPayload, "priceListIds">,
  request: SessionSegmentRequest,
): SegmentInput {
  return {
    channel: request.channel,
    lang: request.lang,
    currency: request.currency,
    priceListIds: payload.priceListIds,
  }
}
