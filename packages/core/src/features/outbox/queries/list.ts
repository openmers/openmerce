import { outbox } from "@openmers/db"
import { and, desc, eq, lt } from "drizzle-orm"
import type { Platform } from "../../../platform"

export const OUTBOX_LIST_STATUSES = ["pending", "failed", "dead"] as const

export type OutboxListStatus = (typeof OUTBOX_LIST_STATUSES)[number]

export type OutboxListItem = {
  /** Public id (`evt_…`); internal integer ids never leave the API. */
  id: string
  kind: string
  topic: string
  status: OutboxListStatus
  attempts: number
  lastError: string | null
  nextAttemptAt: number
  updatedAt: number
}

export type ListOutboxInput = {
  cursor?: number
  limit?: number
  status: OutboxListStatus
}

const MAX_LIMIT = 100

/** `pending` / `failed` / `dead` rows, newest first; no payload body (it may carry customer data). */
export async function listOutbox(
  p: Pick<Platform, "db">,
  input: ListOutboxInput,
): Promise<{ items: OutboxListItem[]; nextCursor: number | null }> {
  const limit = Math.min(Math.max(1, input.limit ?? 50), MAX_LIMIT)
  const rows = await p.db
    .select({
      id: outbox.id,
      publicId: outbox.publicId,
      kind: outbox.kind,
      event: outbox.event,
      attempts: outbox.attempts,
      lastError: outbox.lastError,
      nextAttemptAt: outbox.nextAttemptAt,
      updatedAt: outbox.updatedAt,
    })
    .from(outbox)
    .where(
      and(
        eq(outbox.status, input.status),
        input.cursor === undefined ? undefined : lt(outbox.id, input.cursor),
      ),
    )
    .orderBy(desc(outbox.id))
    .limit(limit + 1)
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map((row) => ({
      id: row.publicId,
      kind: row.kind,
      topic: row.event ?? row.kind,
      status: input.status,
      attempts: row.attempts,
      lastError: row.lastError,
      nextAttemptAt: row.nextAttemptAt,
      updatedAt: row.updatedAt,
    })),
    nextCursor: rows.length > limit && last ? last.id : null,
  }
}
