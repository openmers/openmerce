import { customerChannels, customers } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { ANONYMOUS_ACTOR, type CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../account/auditActor"
import { CustomerError } from "../types"

export type ClearBounceInput = {
  customerPublicId: string
  channelId: number
  /** Request clock; defaults to `Date.now()` when called outside a request context. */
  now?: number
  requestId?: string
  actor?: CtxActor
}

/**
 * Clears a hard-bounce mark (`customers.email_bounced_at`) so delivery may try the address again.
 * The consent log is untouched: a previous `bounce` withdrawal stays, and marketing consent is
 * never re-granted here. A no-op on an address that is not bounced writes no audit row.
 *
 * A channel-scoped miss reads as `NOT_FOUND`; `anonymized` refuses with `CUSTOMER_ANONYMIZED`;
 * a merged source refuses with `CUSTOMER_MERGED`.
 */
export async function clearBounce(
  platform: Platform,
  input: ClearBounceInput,
): Promise<{ changed: boolean }> {
  const now = input.now ?? Date.now()
  const db = platform.db

  const [row] = await db
    .select({
      id: customers.id,
      state: customers.state,
      mergedInto: customers.mergedInto,
      emailBouncedAt: customers.emailBouncedAt,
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
    throw new CustomerError("CUSTOMER_ANONYMIZED", "anonymized customer cannot clear a bounce")
  }
  if (row.mergedInto !== null) {
    throw new CustomerError("CUSTOMER_MERGED", "merged customer cannot clear a bounce")
  }
  if (row.emailBouncedAt === null) return { changed: false }

  const guard = sql`${customers.emailBouncedAt} IS NOT NULL`
  // Audit only when the guarded update actually cleared the mark.
  const moved = sql`EXISTS (SELECT 1 FROM ${customers} WHERE ${customers.id} = ${row.id}
    AND ${customers.emailBouncedAt} IS NULL)`

  const result = await platform.atomic([
    db
      .update(customers)
      .set({ emailBouncedAt: null, version: sql`${customers.version} + 1`, updatedAt: now })
      .where(and(eq(customers.id, row.id), guard))
      .toSQL(),
    auditStatement(
      db,
      {
        actor: auditActorOf(input.actor ?? ANONYMOUS_ACTOR),
        action: "customers:clear_bounce",
        entityType: "customer",
        entityPublicId: input.customerPublicId,
        channelId: input.channelId,
        after: { emailBouncedAt: null },
        requestId: input.requestId,
      },
      now,
      moved,
    ),
  ])
  return { changed: (result[0] ?? 0) > 0 }
}
