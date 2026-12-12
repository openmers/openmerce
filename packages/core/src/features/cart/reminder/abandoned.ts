import { type SQL, sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"
import { CartError } from "../types"
import { resolveCartReminderSettings } from "./settings"

export const HOUR_MS = 3_600_000
export const ABANDONED_PAGE_DEFAULT = 50
export const ABANDONED_PAGE_MAX = 100

/**
 * An abandoned cart (alias `c`): `active`, not expired, idle for `delayMs` (every line write bumps
 * `updated_at`), at least one line, and no checkout reservation (in checkout or already an order).
 * Shared by the reminder job and the admin list so both mean the same carts.
 */
export function abandonedCartSql(channelId: number, now: number, delayMs: number): SQL {
  return sql`c."channel_id" = ${channelId} AND c."status" = 'active'
      AND c."expires_at" > ${now} AND c."updated_at" <= ${now - delayMs}
      AND EXISTS (SELECT 1 FROM "cart_lines" l WHERE l."cart_id" = c."id")
      AND NOT EXISTS (SELECT 1 FROM "checkout_reservations" r WHERE r."cart_id" = c."id")`
}

export type AbandonedCartRow = {
  cartId: string
  /** The owner (null for a guest cart); lets the caller price the cart with the owner's groups. */
  customer: { id: number; publicId: string } | null
  email: string | null
  itemCount: number
  currency: string
  updatedAt: number
  reminderSentAt: number | null
}

const CURSOR_SHAPE = /^(\d{1,16}):(\d{1,16})$/

/**
 * Admin read: the channel's abandoned carts (idle threshold = the reminder delay setting, whether or
 * not reminders are on), most recently touched first. Keyset on `(updated_at, id)`; the cursor is
 * `updatedAt:id`. E-mail: the cart's own (guest checkout) or else the owner's.
 */
export async function listAbandonedCarts(
  p: Pick<Platform, "db" | "batch">,
  input: { channelId: number; now: number; cursor?: string; limit?: number },
): Promise<{ items: AbandonedCartRow[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(1, input.limit ?? ABANDONED_PAGE_DEFAULT), ABANDONED_PAGE_MAX)
  let after = sql``
  if (input.cursor) {
    const match = CURSOR_SHAPE.exec(input.cursor)
    if (!match) throw new CartError("INVALID_INPUT", "invalid cursor")
    const [updatedAt, id] = [Number(match[1]), Number(match[2])]
    after = sql` AND (c."updated_at" < ${updatedAt} OR (c."updated_at" = ${updatedAt} AND c."id" < ${id}))`
  }
  const { delayHours } = await resolveCartReminderSettings(p.db, input.channelId)
  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT c."id", c."public_id", cu."id" AS customer_id, cu."public_id" AS customer_public_id, c."currency", c."updated_at", c."reminded_at",
        coalesce(nullif(trim(c."email"), ''), cu."email") AS email,
        (SELECT sum(l."quantity") FROM "cart_lines" l WHERE l."cart_id" = c."id") AS item_count
      FROM "carts" c LEFT JOIN "customers" cu ON cu."id" = c."customer_id"
      WHERE ${abandonedCartSql(input.channelId, input.now, delayHours * HOUR_MS)}${after}
      ORDER BY c."updated_at" DESC, c."id" DESC LIMIT ${limit + 1}`),
  ])
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map((r) => ({
      cartId: String(r.public_id),
      customer:
        r.customer_id == null
          ? null
          : { id: Number(r.customer_id), publicId: String(r.customer_public_id) },
      email: r.email == null ? null : String(r.email),
      itemCount: Number(r.item_count ?? 0),
      currency: String(r.currency),
      updatedAt: Number(r.updated_at),
      reminderSentAt: r.reminded_at == null ? null : Number(r.reminded_at),
    })),
    nextCursor:
      rows.length > limit && last ? `${Number(last.updated_at)}:${Number(last.id)}` : null,
  }
}
