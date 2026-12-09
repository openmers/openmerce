import { channels, prices, productChannels, products, productVariants } from "@openmers/db"
import { and, asc, eq, gt, isNull, notExists, type SQL } from "drizzle-orm"
import type { Db } from "../../../platform"
import type { PricingCtx } from "../types"
import { PricingError } from "../types"

export type ListNoPriceVariantsInput = {
  cursor?: string
  limit?: number
}

export type NoPriceVariantItem = {
  variantPublicId: string
  sku: string
  productPublicId: string
}

export type ListNoPriceVariantsResult = {
  items: NoPriceVariantItem[]
  nextCursor: string | null
}

export const NO_PRICE_PAGE_DEFAULT = 50
export const NO_PRICE_PAGE_MAX = 200

export function noPricePageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? NO_PRICE_PAGE_DEFAULT), NO_PRICE_PAGE_MAX)
}

const CURSOR_SHAPE = /^\d{1,16}$/

/** The cursor only carries the variant's internal id; the row's public id is what the client sees. */
export function decodeNoPriceCursor(value: string): number {
  if (!CURSOR_SHAPE.test(value)) throw new PricingError("INVALID_INPUT", "geçersiz imleç")
  return Number(value)
}

/**
 * Active, non-deleted variants of `channelId` that have no `prices` row in `defaultPriceListId`.
 * Walks `product_channels(channel_id, product_id)` → PK joins, and checks the `prices` PK prefix
 * `(price_list_id, variant_id)` with `NOT EXISTS` (`assertNoFullScan` test). Keyset on variant id.
 * With no default list every active variant is returned (there is nothing to check against).
 */
export function listNoPriceVariantsQuery(
  db: Db,
  channelId: number,
  defaultPriceListId: number | null,
  input: ListNoPriceVariantsInput = {},
) {
  const filters: SQL[] = [
    eq(productChannels.channelId, channelId),
    isNull(products.deletedAt),
    eq(products.status, "active"),
    isNull(productVariants.deletedAt),
  ]
  if (input.cursor) filters.push(gt(productVariants.id, decodeNoPriceCursor(input.cursor)))
  if (defaultPriceListId !== null) {
    filters.push(
      notExists(
        db
          .select({ one: prices.minQty })
          .from(prices)
          .where(
            and(
              eq(prices.priceListId, defaultPriceListId),
              eq(prices.variantId, productVariants.id),
            ),
          ),
      ),
    )
  }
  return db
    .select({
      id: productVariants.id,
      variantPublicId: productVariants.publicId,
      sku: productVariants.sku,
      productPublicId: products.publicId,
    })
    .from(productChannels)
    .innerJoin(products, eq(products.id, productChannels.productId))
    .innerJoin(productVariants, eq(productVariants.productId, products.id))
    .where(and(...filters))
    .orderBy(asc(productVariants.id))
    .limit(noPricePageSize(input.limit) + 1)
}

/** Admin read: the channel's default list decides the price-list scope (none = every active variant). */
export async function listNoPriceVariants(
  ctx: Pick<PricingCtx, "platform" | "channel">,
  input: ListNoPriceVariantsInput = {},
): Promise<ListNoPriceVariantsResult> {
  const db = ctx.platform.db
  const limit = noPricePageSize(input.limit)
  const [channel] = await db
    .select({ defaultPriceListId: channels.defaultPriceListId })
    .from(channels)
    .where(eq(channels.id, ctx.channel.id))
  const rows = await listNoPriceVariantsQuery(
    db,
    ctx.channel.id,
    channel?.defaultPriceListId ?? null,
    input,
  )
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map(({ variantPublicId, sku, productPublicId }) => ({
      variantPublicId,
      sku,
      productPublicId,
    })),
    nextCursor: rows.length > limit && last ? String(last.id) : null,
  }
}
