import type { channelDomains, channels } from "@openmers/db"
import { DomainError, registerDomainStatus } from "../../errors"

export type ChannelRow = typeof channels.$inferSelect
export type ChannelDomain = typeof channelDomains.$inferSelect
export type Channel = ChannelRow & { domains: ChannelDomain[] }

export type ChannelErrorCode = "UNKNOWN_DOMAIN" | "DEFAULT_CHANNEL" | "INVALID_CHANNEL"

const CHANNEL_STATUS = {
  UNKNOWN_DOMAIN: 404,
  DEFAULT_CHANNEL: 409,
  INVALID_CHANNEL: 400,
} as const satisfies Record<ChannelErrorCode, number>
registerDomainStatus(CHANNEL_STATUS)

export class ChannelError extends DomainError<ChannelErrorCode> {
  constructor(
    readonly code: ChannelErrorCode,
    message: string,
  ) {
    super(message, CHANNEL_STATUS[code])
  }
}
