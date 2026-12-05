import { outbox } from "@openmers/db"
import { and, desc, eq, lt } from "drizzle-orm"
import type { Platform } from "../../../platform"

export type DeadOutboxItem = {
  /** Public id (`evt_…`); internal integer ids never leave the API. */
  id: string
  kind: string
  topic: string
  attempts: number
  lastError: string | null
  updatedAt: number
}

export type ListDeadOutboxInput = { cursor?: number; limit?: number }

const MAX_LIMIT = 100

/** `dead` rows, newest first; no payload body (it may carry customer data). */
export async function listDeadOutbox(
  p: Pick<Platform, "db">,
  input: ListDeadOutboxInput = {},
): Promise<{ items: DeadOutboxItem[]; nextCursor: number | null }> {
  const limit = Math.min(Math.max(1, input.limit ?? 50), MAX_LIMIT)
  const rows = await p.db
    .select({
      id: outbox.id,
      publicId: outbox.publicId,
      kind: outbox.kind,
      event: outbox.event,
      attempts: outbox.attempts,
      lastError: outbox.lastError,
      updatedAt: outbox.updatedAt,
    })
    .from(outbox)
    .where(
      and(
        eq(outbox.status, "dead"),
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
      attempts: row.attempts,
      lastError: row.lastError,
      updatedAt: row.updatedAt,
    })),
    nextCursor: rows.length > limit && last ? last.id : null,
  }
}
