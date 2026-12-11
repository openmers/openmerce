import {
  productChannels,
  products,
  productVariants,
  variantChannels,
  wishlistItems,
} from "@openmers/db"
import { and, desc, eq, isNull, sql } from "drizzle-orm"
import { DomainError, registerDomainStatus } from "../../errors"
import { type Db, type Platform, sqlStatement } from "../../platform"
import { getWishlistSettings } from "./settings"

/** At most 200 favourites per customer and channel (09-built-in-apps/03-favori-listesi §2). */
export const WISHLIST_LIMIT = 200

export type WishlistErrorCode = "APP_DISABLED" | "NOT_FOUND" | "LIMIT_EXCEEDED"

const WISHLIST_STATUS = {
  APP_DISABLED: 404,
  NOT_FOUND: 404,
  LIMIT_EXCEEDED: 409,
} as const satisfies Record<WishlistErrorCode, number>
registerDomainStatus(WISHLIST_STATUS)

export class WishlistError extends DomainError<WishlistErrorCode> {
  constructor(
    readonly code: WishlistErrorCode,
    message: string,
  ) {
    super(message, WISHLIST_STATUS[code])
  }
}

/** The signed-in customer's list in one channel; the caller resolves both ids from the session. */
export type WishlistOwner = { customerId: number; channelId: number }
export type WishlistItemRef = { productId: string; variantId?: string | null }
export type WishlistItem = { productId: string; variantId: string | null; createdAt: number }

/** A disabled app reads as missing, like any other unknown endpoint. */
export async function assertWishlistEnabled(db: Db): Promise<void> {
  if (!(await getWishlistSettings(db)).enabled) {
    throw new WishlistError("APP_DISABLED", "wishlist is not enabled")
  }
}

/** Internal ids of a live product (and variant) sold in the channel, or `NOT_FOUND`. */
async function resolveRef(db: Db, channelId: number, ref: WishlistItemRef) {
  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .innerJoin(
      productChannels,
      and(eq(productChannels.productId, products.id), eq(productChannels.channelId, channelId)),
    )
    .where(
      and(
        eq(products.publicId, ref.productId),
        eq(products.status, "active"),
        isNull(products.deletedAt),
      ),
    )
    .limit(1)
  if (!product) throw new WishlistError("NOT_FOUND", "product not found")
  if (!ref.variantId) return { productId: product.id, variantId: null }
  const [variant] = await db
    .select({ id: productVariants.id })
    .from(productVariants)
    .innerJoin(
      variantChannels,
      and(
        eq(variantChannels.variantId, productVariants.id),
        eq(variantChannels.channelId, channelId),
      ),
    )
    .where(
      and(
        eq(productVariants.publicId, ref.variantId),
        eq(productVariants.productId, product.id),
        isNull(productVariants.deletedAt),
      ),
    )
    .limit(1)
  if (!variant) throw new WishlistError("NOT_FOUND", "variant not found")
  return { productId: product.id, variantId: variant.id }
}

export async function listWishlist(
  platform: Pick<Platform, "db">,
  owner: WishlistOwner,
): Promise<WishlistItem[]> {
  await assertWishlistEnabled(platform.db)
  return platform.db
    .select({
      productId: products.publicId,
      variantId: productVariants.publicId,
      createdAt: wishlistItems.createdAt,
    })
    .from(wishlistItems)
    .innerJoin(products, eq(products.id, wishlistItems.productId))
    .leftJoin(productVariants, eq(productVariants.id, wishlistItems.variantId))
    .where(
      and(
        eq(wishlistItems.customerId, owner.customerId),
        eq(wishlistItems.channelId, owner.channelId),
      ),
    )
    .orderBy(desc(wishlistItems.createdAt), desc(wishlistItems.id))
    .limit(WISHLIST_LIMIT)
}

/** Idempotent add; the cap is checked inside the insert so concurrent adds cannot pass it. */
export async function addToWishlist(
  platform: Pick<Platform, "db" | "atomic">,
  owner: WishlistOwner,
  ref: WishlistItemRef,
  now: number,
): Promise<void> {
  await assertWishlistEnabled(platform.db)
  const ids = await resolveRef(platform.db, owner.channelId, ref)
  const [inserted] = await platform.atomic([
    sqlStatement(sql`INSERT INTO ${wishlistItems}
      (channel_id, customer_id, product_id, variant_id, created_at)
      SELECT ${owner.channelId}, ${owner.customerId}, ${ids.productId}, ${ids.variantId}, ${now}
      WHERE (SELECT count(*) FROM ${wishlistItems}
        WHERE ${wishlistItems.customerId} = ${owner.customerId}
          AND ${wishlistItems.channelId} = ${owner.channelId}) < ${WISHLIST_LIMIT}
      ON CONFLICT DO NOTHING`),
  ])
  if (inserted) return
  const [existing] = await platform.db
    .select({ id: wishlistItems.id })
    .from(wishlistItems)
    .where(itemMatch(owner, ids))
    .limit(1)
  if (!existing) throw new WishlistError("LIMIT_EXCEEDED", `at most ${WISHLIST_LIMIT} favourites`)
}

function itemMatch(owner: WishlistOwner, ids: { productId: number; variantId: number | null }) {
  return and(
    eq(wishlistItems.customerId, owner.customerId),
    eq(wishlistItems.channelId, owner.channelId),
    eq(wishlistItems.productId, ids.productId),
    ids.variantId === null
      ? isNull(wishlistItems.variantId)
      : eq(wishlistItems.variantId, ids.variantId),
  )
}

/** Removes only the owner's row; a ref the owner never added is a no-op (`removed: false`). */
export async function removeFromWishlist(
  platform: Pick<Platform, "db" | "atomic">,
  owner: WishlistOwner,
  ref: WishlistItemRef,
): Promise<{ removed: boolean }> {
  await assertWishlistEnabled(platform.db)
  // Lookup by public id without the live check, so an archived product can still be removed.
  const variantId = ref.variantId
    ? sql`(SELECT ${productVariants.id} FROM ${productVariants}
        WHERE ${productVariants.publicId} = ${ref.variantId})`
    : null
  const [removed] = await platform.atomic([
    platform.db
      .delete(wishlistItems)
      .where(
        and(
          eq(wishlistItems.customerId, owner.customerId),
          eq(wishlistItems.channelId, owner.channelId),
          sql`${wishlistItems.productId} = (SELECT ${products.id} FROM ${products}
            WHERE ${products.publicId} = ${ref.productId})`,
          variantId
            ? sql`${wishlistItems.variantId} = ${variantId}`
            : isNull(wishlistItems.variantId),
        ),
      )
      .toSQL(),
  ])
  return { removed: (removed ?? 0) > 0 }
}
