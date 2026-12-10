import { customerChannels, customers, sessions } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { ANONYMOUS_ACTOR, type CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../account/auditActor"
import { CustomerError } from "../types"

export type CustomerStateAction = "disable" | "enable"

export type SetCustomerStateInput = {
  customerPublicId: string
  channelId: number
  action: CustomerStateAction
  /** Request clock; defaults to `Date.now()` when called outside a request context. */
  now?: number
  requestId?: string
  actor?: CtxActor
}

/**
 * Disables or re-enables a customer (`11-musteriler`): only `active <-> disabled`, so `anonymized`
 * can never come back and a merged alias cannot be resurrected. A no-op on the same state writes no
 * audit row. Runs as one `atomic()` batch:
 *
 * - the customer row flips state with a version bump;
 * - on disable the customer's sessions (by `customer_id` and `user_id`) are revoked, so an existing
 *   `om_s` cookie stops resolving; the shop session lookup and the sign-in hook already refuse a
 *   non-`active` customer, this removes the rows too;
 * - the audit row (`customers:disable` / `customers:enable`) carries no PII.
 *
 * A channel-scoped miss reads as `NOT_FOUND`; `anonymized` refuses with `CUSTOMER_ANONYMIZED`;
 * a merged source refuses with `CUSTOMER_MERGED`.
 */
export async function setCustomerState(
  platform: Platform,
  input: SetCustomerStateInput,
): Promise<{ changed: boolean }> {
  const now = input.now ?? Date.now()
  const db = platform.db
  const target = input.action === "disable" ? "disabled" : "active"

  const [row] = await db
    .select({
      id: customers.id,
      state: customers.state,
      userId: customers.userId,
      mergedInto: customers.mergedInto,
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
    throw new CustomerError("CUSTOMER_ANONYMIZED", "anonymized customer cannot change state")
  }
  if (row.mergedInto !== null) {
    throw new CustomerError("CUSTOMER_MERGED", "merged customer cannot change state")
  }
  if (row.state === target) return { changed: false }

  const from = input.action === "disable" ? "active" : "disabled"
  const guard = sql`${customers.state} = ${from}`
  // The audit row is written only when the guarded update actually moved the state.
  const moved = sql`EXISTS (SELECT 1 FROM ${customers} WHERE ${customers.id} = ${row.id}
    AND ${customers.state} = ${target})`

  const stmts = [
    db
      .update(customers)
      .set({ state: target, version: sql`${customers.version} + 1`, updatedAt: now })
      .where(and(eq(customers.id, row.id), guard))
      .toSQL(),
    ...(input.action === "disable"
      ? [
          db.delete(sessions).where(eq(sessions.customerId, row.id)).toSQL(),
          ...(row.userId === null
            ? []
            : [db.delete(sessions).where(eq(sessions.userId, row.userId)).toSQL()]),
        ]
      : []),
    auditStatement(
      db,
      {
        actor: auditActorOf(input.actor ?? ANONYMOUS_ACTOR),
        action: `customers:${input.action}`,
        entityType: "customer",
        entityPublicId: input.customerPublicId,
        channelId: input.channelId,
        after: { op: input.action },
        requestId: input.requestId,
      },
      now,
      moved,
    ),
  ]

  const result = await platform.atomic(stmts)
  return { changed: (result[0] ?? 0) > 0 }
}
