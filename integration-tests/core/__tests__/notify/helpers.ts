import type { EmailMessage, EmailProvider, OutboxJob } from "@openmers/core"
import type Database from "better-sqlite3"
import { NOW } from "../catalog/helpers"
import { seedSettle } from "../checkout/settleHelpers"

export { NOW }

export function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`${what} yok`)
  return value
}

type OutboxRow = {
  id: number
  public_id: string
  kind: OutboxJob["kind"]
  event: string | null
  payload: string
  attempts: number
}

/** Maps a raw outbox row to the consumer-facing `OutboxJob` used by the handlers. */
export function jobFromRow(row: OutboxRow): OutboxJob {
  return {
    id: Number(row.id),
    publicId: row.public_id,
    kind: row.kind,
    topic: row.event ?? row.kind,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    appInstallationId: null,
    attempts: Number(row.attempts),
  }
}

export function outboxRows(conn: Database.Database, event: string): OutboxRow[] {
  return conn
    .prepare(
      `SELECT id, public_id, kind, event, payload, attempts FROM outbox
       WHERE event = ? ORDER BY id`,
    )
    .all(event) as OutboxRow[]
}

/** Settles one order; the returned event row is `order.placed`. */
export async function seedOrderPlaced(conn: Database.Database) {
  const s = await seedSettle(conn, { a: 5, b: 0 })
  const reservation = await s.reserve()
  const settled = await s.settle(s.paid(reservation.publicId, reservation.gross))
  const [row] = outboxRows(conn, "order.placed")
  if (!row) throw new Error("order.placed outbox row yok")
  return {
    s,
    orderPublicId: settled.orderPublicId,
    event: jobFromRow(row),
    channelId: s.ctx.channel.id,
  }
}

export type SentMessages = EmailMessage[]

export function fakeEmail(
  sent: SentMessages,
  onSend?: (message: EmailMessage, call: number) => void,
): EmailProvider {
  return {
    async send(message) {
      sent.push(message)
      onSend?.(message, sent.length)
      return { providerId: `provider_${sent.length}` }
    },
  }
}
