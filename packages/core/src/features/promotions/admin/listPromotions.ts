import { promotionChannels, promotions } from "@openmers/db"
import { and, desc, eq, lt, or, type SQL, sql } from "drizzle-orm"
import { decodePromotionCursor, encodePromotionCursor } from "./cursor"
import type { PromotionAdminCtx, PromotionListItem } from "./types"

export type ListPromotionsInput = {
  cursor?: string
  limit?: number
  enabled?: boolean
  q?: string
}

export const PROMOTION_PAGE_DEFAULT = 50
export const PROMOTION_PAGE_MAX = 100

export function promotionPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? PROMOTION_PAGE_DEFAULT), PROMOTION_PAGE_MAX)
}

/** `%` and `_` in user input are literals; the query always binds them as parameters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

/**
 * Keyset page over promotions linked to the request channel plus unassigned promotions (linked to no
 * channel, so they run nowhere but stay editable here); promotions linked only to other channels are
 * hidden, `(updated_at, public_id)` descending.
 */
export async function listPromotions(
  ctx: Pick<PromotionAdminCtx, "platform" | "channel">,
  input: ListPromotionsInput = {},
): Promise<{ items: PromotionListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = promotionPageSize(input.limit)
  const filters: SQL[] = [
    or(
      sql`EXISTS (SELECT 1 FROM ${promotionChannels}
        WHERE ${promotionChannels.promotionId} = ${promotions.id}
          AND ${promotionChannels.channelId} = ${ctx.channel.id})`,
      sql`NOT EXISTS (SELECT 1 FROM ${promotionChannels}
        WHERE ${promotionChannels.promotionId} = ${promotions.id})`,
    ) as SQL,
  ]
  if (input.enabled !== undefined) filters.push(eq(promotions.enabled, input.enabled))
  const term = input.q?.trim().slice(0, 100)
  if (term) {
    const pattern = `%${escapeLike(term)}%`
    filters.push(sql`(${promotions.name} LIKE ${pattern} ESCAPE '\\'
      OR ${promotions.couponCode} LIKE ${pattern} ESCAPE '\\')`)
  }
  if (input.cursor) {
    const cursor = decodePromotionCursor(input.cursor)
    const older = lt(promotions.updatedAt, cursor.updatedAt)
    const tie = and(
      eq(promotions.updatedAt, cursor.updatedAt),
      lt(promotions.publicId, cursor.publicId),
    )
    filters.push(or(older, tie) as SQL)
  }
  const rows = await db
    .select({
      id: promotions.id,
      publicId: promotions.publicId,
      name: promotions.name,
      version: promotions.version,
      startsAt: promotions.startsAt,
      endsAt: promotions.endsAt,
      enabled: promotions.enabled,
      priority: promotions.priority,
      couponCode: promotions.couponCode,
      usageLimit: promotions.usageLimit,
      perCustomerLimit: promotions.perCustomerLimit,
      used: promotions.used,
      stackable: promotions.stackable,
      applyToContract: promotions.applyToContract,
      createdAt: promotions.createdAt,
      updatedAt: promotions.updatedAt,
    })
    .from(promotions)
    .where(and(...filters))
    .orderBy(desc(promotions.updatedAt), desc(promotions.publicId))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map((row) => ({
      publicId: row.publicId,
      name: row.name,
      version: row.version,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      enabled: row.enabled,
      priority: row.priority,
      couponCode: row.couponCode,
      usageLimit: row.usageLimit,
      perCustomerLimit: row.perCustomerLimit,
      used: row.used,
      stackable: row.stackable,
      applyToContract: row.applyToContract,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
    nextCursor: rows.length > limit && last ? encodePromotionCursor(last) : null,
  }
}
