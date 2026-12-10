import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { OPEN_RESERVATION_STATUSES } from "../../checkout/types"

/** A manual-transfer reservation still waiting for its bank transfer. */
export type PendingTransfer = {
  /** Reservation public id; also the reference the customer writes on the transfer. */
  id: string
  email: string | null
  amount: number
  currency: string
  created: number
  expires: number
}

export type ListPendingTransfersInput = {
  channelId: number
  /** Manual methods that wait for money (`bankTransfer`); cash on delivery is excluded. */
  methodIds: readonly number[]
  limit?: number
}

/**
 * Open reservations of the channel's manual transfer methods, newest first. Admin reads only; the
 * amount, currency and email come from the reservation snapshot the customer checked out with.
 */
export async function listPendingTransfers(
  p: Pick<Platform, "batch">,
  input: ListPendingTransfersInput,
): Promise<PendingTransfer[]> {
  if (input.methodIds.length === 0) return []
  const statuses = sql.join(
    OPEN_RESERVATION_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  )
  const ids = sql.join(
    input.methodIds.map((id) => sql`${id}`),
    sql`, `,
  )
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT "public_id", "expires_at", "created_at",
        json_extract("snapshot", '$.email') AS "email",
        json_extract("snapshot", '$.totals.gross') AS "amount",
        json_extract("snapshot", '$.currency') AS "currency"
      FROM "checkout_reservations"
      WHERE "channel_id" = ${input.channelId}
        AND "status" IN (${statuses})
        AND "payment_method_id" IN (${ids})
      ORDER BY "created_at" DESC, "public_id" DESC
      LIMIT ${input.limit ?? 100}`),
  ])
  return rows.map((row) => ({
    id: String(row.public_id),
    email: row.email == null ? null : String(row.email),
    amount: Number(row.amount),
    currency: String(row.currency),
    created: Number(row.created_at),
    expires: Number(row.expires_at),
  }))
}
