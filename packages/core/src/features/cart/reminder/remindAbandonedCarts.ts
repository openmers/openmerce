import { sql } from "drizzle-orm"
import { type AtomicStatement, type Platform, sqlStatement } from "../../../platform"
import { enqueueStatement } from "../../outbox"
import { getSettings, type ScopeRef } from "../../settings"
import { readCartReminderSettings } from "./settings"

/** At most this many reminders per run; keeps the atomic batch small. */
export const CART_REMINDER_LIMIT = 100
export const CART_REMINDER_EVENT = "cart.reminder"

const HOUR_MS = 3_600_000

/**
 * Carts worth one reminder: `active`, never reminded, not expired, idle for `delay` (every line
 * write bumps `updated_at`), at least one line, and no checkout reservation (in checkout or already
 * an order). The owner is a signed-in, active customer with a deliverable e-mail who granted
 * marketing e-mail consent.
 */
function eligibleSql(channelId: number, now: number, delayMs: number, limit: number) {
  return sql`SELECT c."id", c."public_id" FROM "carts" c
    JOIN "customers" cu ON cu."id" = c."customer_id"
    WHERE c."channel_id" = ${channelId} AND c."status" = 'active' AND c."reminded_at" IS NULL
      AND c."expires_at" > ${now} AND c."updated_at" <= ${now - delayMs}
      AND EXISTS (SELECT 1 FROM "cart_lines" l WHERE l."cart_id" = c."id")
      AND NOT EXISTS (SELECT 1 FROM "checkout_reservations" r WHERE r."cart_id" = c."id")
      AND cu."user_id" IS NOT NULL AND cu."state" = 'active' AND trim(cu."email") <> ''
      AND cu."email_bounced_at" IS NULL AND cu."deletion_requested_at" IS NULL
      AND EXISTS (SELECT 1 FROM "customer_consent_state" s WHERE s."customer_id" = cu."id"
        AND s."channel" = 'email' AND s."purpose" = 'marketing' AND s."status" = 'granted')
    ORDER BY c."updated_at", c."id" LIMIT ${limit}`
}

/** Event first (guard sees the pre-state), then the mark; both in the caller's `atomic()`. */
function reminderStatements(
  p: Pick<Platform, "db">,
  cart: { id: number; publicId: string },
  now: number,
): AtomicStatement[] {
  const unreminded = sql`EXISTS (SELECT 1 FROM "carts" WHERE "id" = ${cart.id}
    AND "reminded_at" IS NULL AND "status" = 'active')`
  return [
    enqueueStatement(
      p.db,
      {
        kind: "event",
        event: CART_REMINDER_EVENT,
        payload: { cart: cart.publicId },
        dedupeKey: `cart_reminder:${cart.publicId}`,
      },
      now,
      unreminded,
    ),
    sqlStatement(sql`UPDATE "carts" SET "reminded_at" = ${now}
      WHERE "id" = ${cart.id} AND "reminded_at" IS NULL AND "status" = 'active'`),
  ]
}

/**
 * Enqueues one `cart.reminder` event per abandoned cart on channels that enabled
 * `cart.abandonedReminder.enabled`, marking `reminded_at` in the same atomic batch so a cart is
 * never reminded twice. Returns the number of carts marked.
 */
export async function remindAbandonedCarts(
  p: Pick<Platform, "db" | "atomic" | "batch">,
  input: { now: number; limit?: number },
): Promise<number> {
  let left = input.limit ?? CART_REMINDER_LIMIT
  const [channelRows = []] = await p.batch([sqlStatement(sql`SELECT "id" FROM "channels"`)])
  const channelIds = channelRows.map((r) => Number(r.id))
  const refs: ScopeRef[] = [
    { scope: "global", scopeId: 0 },
    ...channelIds.map((id) => ({ scope: "channel" as const, scopeId: id })),
  ]
  const rows = await getSettings(p.db, refs)
  let marked = 0
  for (const channelId of channelIds) {
    if (left <= 0) break
    const settings = readCartReminderSettings(rows, channelId)
    if (!settings.enabled) continue
    const [carts = []] = await p.batch([
      sqlStatement(eligibleSql(channelId, input.now, settings.delayHours * HOUR_MS, left)),
    ])
    if (carts.length === 0) continue
    const statements = carts.flatMap((r) =>
      reminderStatements(p, { id: Number(r.id), publicId: String(r.public_id) }, input.now),
    )
    const result = await p.atomic(statements)
    for (let i = 1; i < result.length; i += 2) marked += result[i] ?? 0
    left -= carts.length
  }
  return marked
}
