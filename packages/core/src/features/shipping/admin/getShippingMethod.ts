import {
  channels,
  shippingMethodChannels,
  shippingMethods,
  stockLocations,
  taxCategories,
  zones,
} from "@openmers/db"
import { eq } from "drizzle-orm"
import { toShippingMethodDetail } from "./mapping"
import type { ShippingMethodAdminCtx, ShippingMethodDetail } from "./types"

/** Normalized read for admin: the method row plus its channel `public_id`s and reference `public_id`s. */
export async function getShippingMethod(
  ctx: Pick<ShippingMethodAdminCtx, "platform">,
  publicId: string,
): Promise<ShippingMethodDetail | null> {
  const db = ctx.platform.db
  const row = (
    await db
      .select({
        id: shippingMethods.id,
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
      .where(eq(shippingMethods.publicId, publicId))
      .limit(1)
  )[0]
  if (!row) return null
  const channelRows = await db
    .select({ publicId: channels.publicId })
    .from(shippingMethodChannels)
    .innerJoin(channels, eq(channels.id, shippingMethodChannels.channelId))
    .where(eq(shippingMethodChannels.shippingMethodId, row.id))
    .orderBy(channels.id)
  return toShippingMethodDetail(
    row,
    channelRows.map((channel) => channel.publicId),
  )
}
