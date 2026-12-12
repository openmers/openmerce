import { products, productVariants, backInStockSubscriptions as subs } from "@openmers/db"
import { and, count, desc, eq, isNull } from "drizzle-orm"
import type { Platform } from "../../platform"
import { assertBackInStockEnabled } from "./subscribe"

export type BackInStockDemand = {
  variantId: string
  productId: string
  sku: string
  /** Active (not yet notified) subscriptions. */
  waiting: number
}

/**
 * Variants with the most customers waiting in one channel, highest first. No addresses leave here.
 * shortcut: top `limit` only, no cursor; add paging when stores need the full tail.
 */
export async function listBackInStockDemand(
  platform: Pick<Platform, "db">,
  input: { channelId: number; limit: number },
): Promise<BackInStockDemand[]> {
  await assertBackInStockEnabled(platform.db)
  const waiting = count(subs.id)
  return platform.db
    .select({
      variantId: productVariants.publicId,
      productId: products.publicId,
      sku: productVariants.sku,
      waiting,
    })
    .from(subs)
    .innerJoin(productVariants, eq(productVariants.id, subs.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(eq(subs.channelId, input.channelId), isNull(subs.notifiedAt)))
    .groupBy(subs.variantId)
    .orderBy(desc(waiting), desc(subs.variantId))
    .limit(input.limit)
}
