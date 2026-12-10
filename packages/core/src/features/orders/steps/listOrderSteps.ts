import { orders } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { allowAllScope, type CompiledScope, withScope } from "../../auth"

/** The outbox statuses a step row can carry; no ordering is implied. */
export type OrderStepStatus = "pending" | "sending" | "sent" | "failed" | "dead"

/** Read-only summary of one outbox row; the payload body never leaves the server. */
export type OrderStepView = {
  /** Public id (`evt_…`); internal integer ids stay out. */
  id: string
  kind: string
  topic: string
  status: OrderStepStatus
  attempts: number
  lastError: string | null
  nextAttemptAt: number
  createdAt: number
  updatedAt: number
}

/** Last-error text is clipped so a provider body cannot dominate the response. */
export const ORDER_STEP_ERROR_MAX = 200

export type ListOrderStepsInput = {
  orderPublicId: string
  channelId: number
  /** Admin record-level policy; absent means unrestricted. */
  scope?: CompiledScope
}

/** Error text trimmed to `ORDER_STEP_ERROR_MAX` characters, `null` when absent. */
function shortError(value: unknown): string | null {
  if (value == null) return null
  const text = String(value).trim()
  if (text.length <= ORDER_STEP_ERROR_MAX) return text
  return `${text.slice(0, ORDER_STEP_ERROR_MAX - 1)}…`
}

/**
 * Outbox rows whose payload names the order (`$.order`), oldest first. The owning order must match
 * the channel and record scope, so an out-of-scope order yields an empty list. No payload is read
 * into the result: only topic, status, attempts, error and timestamps.
 */
export async function listOrderSteps(
  p: Pick<Platform, "batch">,
  input: ListOrderStepsInput,
): Promise<OrderStepView[]> {
  const where = withScope(input.scope ?? allowAllScope(), {
    table: orders,
    where: sql`"orders"."public_id" = ${input.orderPublicId}
      AND "orders"."channel_id" = ${input.channelId}`,
  }).where
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT o."public_id", o."kind", o."event", o."status", o."attempts",
        o."last_error", o."next_attempt_at", o."created_at", o."updated_at"
      FROM "outbox" o
      WHERE json_extract(o."payload", '$.order') = ${input.orderPublicId}
        AND EXISTS (SELECT 1 FROM "orders" WHERE ${where ?? sql`1 = 1`})
      ORDER BY o."created_at" ASC, o."id" ASC`),
  ])
  return rows.map((row) => ({
    id: String(row.public_id),
    kind: String(row.kind),
    topic: row.event == null ? String(row.kind) : String(row.event),
    status: String(row.status) as OrderStepStatus,
    attempts: Number(row.attempts),
    lastError: shortError(row.last_error),
    nextAttemptAt: Number(row.next_attempt_at),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }))
}
