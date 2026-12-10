import { customerChannels, customers } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { ANONYMOUS_ACTOR, type CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../account/auditActor"
import { CustomerError } from "../types"

export type SetLegalHoldInput = {
  customerPublicId: string
  channelId: number
  on: boolean
  /** Request clock; defaults to `Date.now()` when called outside a request context. */
  now?: number
  requestId?: string
  actor?: CtxActor
}

/**
 * Sets or clears the legal hold flag. While it is on, anonymization (manual or by the retention
 * sweep) is refused and a pending deletion request just waits. A no-op on the same value writes no
 * audit row; a change writes `customers:legal_hold` without PII.
 *
 * A channel-scoped miss reads as `NOT_FOUND`; `anonymized` refuses with `CUSTOMER_ANONYMIZED`;
 * a merged source refuses with `CUSTOMER_MERGED`.
 */
export async function setLegalHold(
  platform: Platform,
  input: SetLegalHoldInput,
): Promise<{ changed: boolean }> {
  const now = input.now ?? Date.now()
  const db = platform.db

  const [row] = await db
    .select({
      id: customers.id,
      state: customers.state,
      mergedInto: customers.mergedInto,
      legalHold: customers.legalHold,
    })
    .from(customers)
    .where(
      and(
        eq(customers.publicId, input.customerPublicId),
        sql`EXISTS (SELECT 1 FROM ${customerChannels}
          WHERE ${customerChannels.customerId} = ${customers.id}
            AND ${customerChannels.channelId} = ${input.channelId})`,
      ),
    )
    .limit(1)
  if (!row) throw new CustomerError("NOT_FOUND", "customer not found")
  if (row.state === "anonymized") {
    throw new CustomerError("CUSTOMER_ANONYMIZED", "anonymized customer cannot be held")
  }
  if (row.mergedInto !== null) {
    throw new CustomerError("CUSTOMER_MERGED", "merged customer cannot be held")
  }
  if (row.legalHold === input.on) return { changed: false }

  const flag = input.on ? 1 : 0
  const guard = sql`${customers.state} <> 'anonymized' AND ${customers.legalHold} <> ${flag}`
  // Audit only when the guarded update actually flipped the flag.
  const moved = sql`EXISTS (SELECT 1 FROM ${customers} WHERE ${customers.id} = ${row.id}
    AND ${customers.legalHold} = ${flag})`

  const result = await platform.atomic([
    db
      .update(customers)
      .set({ legalHold: input.on, version: sql`${customers.version} + 1`, updatedAt: now })
      .where(and(eq(customers.id, row.id), guard))
      .toSQL(),
    auditStatement(
      db,
      {
        actor: auditActorOf(input.actor ?? ANONYMOUS_ACTOR),
        action: "customers:legal_hold",
        entityType: "customer",
        entityPublicId: input.customerPublicId,
        channelId: input.channelId,
        after: { legalHold: input.on },
        requestId: input.requestId,
      },
      now,
      moved,
    ),
  ])
  return { changed: (result[0] ?? 0) > 0 }
}
