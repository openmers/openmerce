// `notification_log` writer and provider-error redaction. The log keeps a masked recipient only, so a
// provider message that echoes the address, the reset URL or the token is scrubbed before it lands
// in `error` (15-bildirimler §8).
import { notificationLog } from "@openmers/db"
import type { Platform } from "../../../platform"
import { maskRecipient } from "../log/maskRecipient"

const MAX_ERROR_LENGTH = 500

export type LogStatus = "sent" | "failed" | "skipped_no_provider"

export type LogInput = {
  type: string
  channel: "email"
  salesChannelId: number
  recipient: string
  status: LogStatus
  providerId: string | null
  error: string | null
  outboxPublicId: string
  now: number
}

export function safeError(error: unknown, secrets: readonly string[]): string {
  let message = error instanceof Error ? error.message : String(error)
  for (const secret of secrets) {
    if (secret.length > 0) message = message.split(secret).join("[redacted]")
  }
  message = message
    .replace(/[^\s@]+@[^\s@]+/g, "[email]")
    .replace(/otk_[A-Za-z0-9_-]+/g, "[token]")
    .replace(/https?:\/\/\S+/g, "[url]")
  return message.slice(0, MAX_ERROR_LENGTH)
}

/** One row per outbox id; a retried delivery overwrites the earlier failure. */
export async function writeLog(p: Pick<Platform, "db">, input: LogInput): Promise<void> {
  const row = {
    type: input.type,
    channel: input.channel,
    salesChannelId: input.salesChannelId,
    recipient: maskRecipient(input.recipient),
    status: input.status,
    providerId: input.providerId,
    error: input.error,
    outboxPublicId: input.outboxPublicId,
    createdAt: input.now,
  }
  await p.db
    .insert(notificationLog)
    .values(row)
    .onConflictDoUpdate({
      target: notificationLog.outboxPublicId,
      set: {
        type: row.type,
        channel: row.channel,
        salesChannelId: row.salesChannelId,
        recipient: row.recipient,
        status: row.status,
        providerId: row.providerId,
        error: row.error,
      },
    })
}
