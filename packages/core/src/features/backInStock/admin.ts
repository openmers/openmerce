import {
  channels,
  products,
  productTranslations,
  productVariants,
  backInStockSubscriptions as subs,
} from "@openmers/db"
import { and, count, desc, eq, isNull, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { assertBackInStockEnabled } from "./subscribe"

export type BackInStockDemand = {
  variantId: string
  productId: string
  sku: string
  /** Name in the channel's default language; the SKU when the product has no translation. */
  name: string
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
  const t = productTranslations
  // Default language first, then a channel override before the global row; any language as fallback.
  const name = sql<string>`coalesce((SELECT ${t.name} FROM ${t} WHERE ${t.productId} = ${products.id}
    AND (${t.channelId} IS NULL OR ${t.channelId} = ${input.channelId})
    ORDER BY ${t.lang} = (SELECT ${channels.defaultLang} FROM ${channels} WHERE ${channels.id} = ${input.channelId}) DESC,
    ${t.channelId} IS NULL, ${t.lang} LIMIT 1), ${productVariants.sku})`
  return platform.db
    .select({
      variantId: productVariants.publicId,
      productId: products.publicId,
      sku: productVariants.sku,
      name,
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
