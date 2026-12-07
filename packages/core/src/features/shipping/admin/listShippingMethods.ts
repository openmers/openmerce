import {
  shippingMethodChannels,
  shippingMethods,
  stockLocations,
  taxCategories,
  zones,
} from "@openmers/db"
import { and, desc, eq, lt, or, type SQL, sql } from "drizzle-orm"
import { decodeShippingMethodCursor, encodeShippingMethodCursor } from "./cursor"
import { toShippingMethodListItem } from "./mapping"
import type { ShippingMethodAdminCtx, ShippingMethodListItem } from "./types"

export type ListShippingMethodsInput = {
  cursor?: string
  limit?: number
}

export const SHIPPING_METHOD_PAGE_DEFAULT = 50
export const SHIPPING_METHOD_PAGE_MAX = 100

export function shippingMethodPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? SHIPPING_METHOD_PAGE_DEFAULT), SHIPPING_METHOD_PAGE_MAX)
}

/**
 * Keyset page over shipping methods linked to the request channel plus unassigned methods (linked to
 * no channel, so they are offered nowhere but stay editable here); methods linked only to other
 * channels are hidden, `(updated_at, public_id)` descending.
 */
export async function listShippingMethods(
  ctx: Pick<ShippingMethodAdminCtx, "platform" | "channel">,
  input: ListShippingMethodsInput = {},
): Promise<{ items: ShippingMethodListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = shippingMethodPageSize(input.limit)
  const filters: SQL[] = [
    or(
      sql`EXISTS (SELECT 1 FROM ${shippingMethodChannels}
        WHERE ${shippingMethodChannels.shippingMethodId} = ${shippingMethods.id}
          AND ${shippingMethodChannels.channelId} = ${ctx.channel.id})`,
      sql`NOT EXISTS (SELECT 1 FROM ${shippingMethodChannels}
        WHERE ${shippingMethodChannels.shippingMethodId} = ${shippingMethods.id})`,
    ) as SQL,
  ]
  if (input.cursor) {
    const cursor = decodeShippingMethodCursor(input.cursor)
    const older = lt(shippingMethods.updatedAt, cursor.updatedAt)
    const tie = and(
      eq(shippingMethods.updatedAt, cursor.updatedAt),
      lt(shippingMethods.publicId, cursor.publicId),
    )
    filters.push(or(older, tie) as SQL)
  }
  const rows = await db
    .select({
      publicId: shippingMethods.publicId,
      name: shippingMethods.name,
      zonePublicId: zones.publicId,
      checkerCode: shippingMethods.checkerCode,
      checkerArgs: shippingMethods.checkerArgs,
      calculatorCode: shippingMethods.calculatorCode,
      calculatorArgs: shippingMethods.calculatorArgs,
      taxCategoryCode: taxCategories.code,
      pickupPublicId: stockLocations.publicId,
      createdAt: shippingMethods.createdAt,
      updatedAt: shippingMethods.updatedAt,
    })
    .from(shippingMethods)
    .leftJoin(zones, eq(zones.id, shippingMethods.zoneId))
    .innerJoin(taxCategories, eq(taxCategories.id, shippingMethods.taxCategoryId))
    .leftJoin(stockLocations, eq(stockLocations.id, shippingMethods.pickupLocationId))
    .where(and(...filters))
    .orderBy(desc(shippingMethods.updatedAt), desc(shippingMethods.publicId))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map(toShippingMethodListItem),
    nextCursor: rows.length > limit && last ? encodeShippingMethodCursor(last) : null,
  }
}
