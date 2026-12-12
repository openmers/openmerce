import {
  customers,
  productChannels,
  products,
  productVariants,
  backInStockSubscriptions as subs,
  variantChannels,
} from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { DomainError, registerDomainStatus } from "../../errors"
import { type Db, type Platform, sqlStatement } from "../../platform"
import { getBackInStockSettings } from "./settings"

/** Active (not yet notified) subscriptions allowed per e-mail and channel, and per variant and channel. */
export const BACK_IN_STOCK_LIMITS = { perEmail: 50, perVariant: 10_000 } as const

export type BackInStockErrorCode =
  | "APP_DISABLED"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "ALREADY_AVAILABLE"
  | "LIMIT_EXCEEDED"

const BACK_IN_STOCK_STATUS = {
  APP_DISABLED: 404,
  NOT_FOUND: 404,
  INVALID_INPUT: 400,
  ALREADY_AVAILABLE: 409,
  LIMIT_EXCEEDED: 409,
} as const satisfies Record<BackInStockErrorCode, number>
registerDomainStatus(BACK_IN_STOCK_STATUS)

export class BackInStockError extends DomainError<BackInStockErrorCode> {
  constructor(
    readonly code: BackInStockErrorCode,
    message: string,
  ) {
    super(message, BACK_IN_STOCK_STATUS[code])
  }
}

/** A disabled app reads as missing, like any other unknown endpoint. */
export async function assertBackInStockEnabled(db: Db): Promise<void> {
  if (!(await getBackInStockSettings(db)).enabled) {
    throw new BackInStockError("APP_DISABLED", "back-in-stock is not enabled")
  }
}

/** Addresses are compared and stored trimmed and lower-cased. */
export function normalizeBackInStockEmail(email: string): string {
  return email.normalize("NFC").trim().toLowerCase()
}

export type SubscribeBackInStockInput = {
  channelId: number
  variantId: string
  email: string
  locale: string
  /** Signed-in customer; linked only when the address is the customer's own. */
  customerId?: number | null
}

/** Live variant sold in the channel, with its sellable units over the channel's stock locations. */
async function loadVariant(db: Db, channelId: number, publicId: string) {
  const [variant] = await db
    .select({
      id: productVariants.id,
      trackInventory: productVariants.trackInventory,
      allowBackorder: productVariants.allowBackorder,
      unitFactor: productVariants.unitFactor,
      // A bundle sells from its base variant's stock, `unit_factor` units at a time.
      sellable: sql<number>`(SELECT coalesce(sum(s."on_hand" - s."reserved" - s."safety"), 0)
        FROM "stock_levels" s JOIN "channel_stock_locations" c
          ON c."location_id" = s."location_id" AND c."channel_id" = ${channelId}
        WHERE s."variant_id" = coalesce(${productVariants.baseVariantId}, ${productVariants.id}))`,
    })
    .from(productVariants)
    .innerJoin(
      variantChannels,
      and(
        eq(variantChannels.variantId, productVariants.id),
        eq(variantChannels.channelId, channelId),
      ),
    )
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(
      productChannels,
      and(eq(productChannels.productId, products.id), eq(productChannels.channelId, channelId)),
    )
    .where(
      and(
        eq(productVariants.publicId, publicId),
        isNull(productVariants.deletedAt),
        eq(products.status, "active"),
        isNull(products.deletedAt),
      ),
    )
    .limit(1)
  return variant
}

/**
 * Idempotent subscribe: a repeat keeps one row and re-arms an already notified one. Only a variant that
 * cannot be ordered right now (tracked, no backorder, no sellable unit) accepts subscriptions. Both caps
 * are checked inside the insert so concurrent requests cannot pass them.
 */
export async function subscribeBackInStock(
  platform: Pick<Platform, "db" | "atomic">,
  input: SubscribeBackInStockInput,
  now: number,
): Promise<void> {
  await assertBackInStockEnabled(platform.db)
  const email = normalizeBackInStockEmail(input.email)
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) || !input.locale) {
    throw new BackInStockError("INVALID_INPUT", "a valid e-mail and locale are required")
  }
  const variant = await loadVariant(platform.db, input.channelId, input.variantId)
  if (!variant) throw new BackInStockError("NOT_FOUND", "variant not found")
  const orderable =
    !variant.trackInventory || variant.allowBackorder || variant.sellable >= variant.unitFactor
  if (orderable) throw new BackInStockError("ALREADY_AVAILABLE", "variant is already available")

  const { channelId } = input
  const customerId = input.customerId ?? null
  const [written] = await platform.atomic([
    sqlStatement(sql`INSERT INTO ${subs}
      (channel_id, variant_id, email, customer_id, locale, created_at)
      SELECT ${channelId}, ${variant.id}, ${email},
        (SELECT ${customers.id} FROM ${customers}
          WHERE ${customers.id} = ${customerId} AND ${customers.emailNormalized} = ${email}),
        ${input.locale}, ${now}
      WHERE (SELECT count(*) FROM ${subs} WHERE ${subs.email} = ${email}
          AND ${subs.channelId} = ${channelId} AND ${subs.notifiedAt} IS NULL)
          < ${BACK_IN_STOCK_LIMITS.perEmail}
        AND (SELECT count(*) FROM ${subs} WHERE ${subs.variantId} = ${variant.id}
          AND ${subs.channelId} = ${channelId} AND ${subs.notifiedAt} IS NULL)
          < ${BACK_IN_STOCK_LIMITS.perVariant}
      ON CONFLICT (channel_id, variant_id, email) DO UPDATE SET notified_at = NULL,
        locale = excluded.locale, customer_id = coalesce(excluded.customer_id, customer_id)`),
  ])
  if (written) return
  // Nothing written: either the row is already active (idempotent) or a cap was reached.
  const [active] = await platform.db
    .select({ id: subs.id })
    .from(subs)
    .where(
      and(
        eq(subs.channelId, channelId),
        eq(subs.variantId, variant.id),
        eq(subs.email, email),
        isNull(subs.notifiedAt),
      ),
    )
    .limit(1)
  if (!active) throw new BackInStockError("LIMIT_EXCEEDED", "too many back-in-stock subscriptions")
}
