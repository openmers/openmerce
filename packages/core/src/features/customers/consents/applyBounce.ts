import { customers } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import type { CustomersCtx } from "../types"
import { consentStatements, tryNormalizeEmail } from "./recordConsent"

const MAX_REASON = 500

/**
 * Marks a hard-bounced address (15-bildirimler, bounce): `customers.email_bounced_at` is set so the
 * delivery handler sends nothing more to it, and a `bounce` withdrawal lands in the consent log with
 * the provider reason. Unknown or already bounced addresses are a no-op (`false`).
 */
export async function applyBounce(
  ctx: CustomersCtx,
  email: string,
  reason: string,
): Promise<boolean> {
  const normalized = tryNormalizeEmail(email)
  if (!normalized) return false
  const p = ctx.platform
  const [row] = await p.db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.emailNormalized, normalized), isNull(customers.emailBouncedAt)))
    .limit(1)
  if (!row) return false
  await p.atomic([
    p.db
      .update(customers)
      .set({ emailBouncedAt: ctx.now })
      .where(and(eq(customers.id, row.id), isNull(customers.emailBouncedAt)))
      .toSQL(),
    ...consentStatements(
      p,
      {
        customerId: row.id,
        granted: false,
        source: "bounce",
        reason: reason.slice(0, MAX_REASON) || null,
      },
      ctx.now,
    ),
  ])
  return true
}
