import { channels, priceLists } from "@openmers/db"
import { and, eq, isNull, sql } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../../catalog/products/types"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import {
  assertCurrency,
  assertWindow,
  mapPricingWriteError,
  PRICE_LIST_TYPES,
  type PriceListType,
  type PricingCtx,
  PricingError,
} from "../types"

export type CreatePriceListInput = {
  name: string
  /** Immutable after creation (`prices.currency` stays the same as this). */
  currency: string
  type: PriceListType
  priority?: number
  startsAt?: number | null
  endsAt?: number | null
  includesTax: boolean
}

/**
 * Price list + audit for `ctx.channel` in one `atomic()`. One `base` per channel × currency
 * (the partial unique index is the last gate): a second `base` is `CONFLICT`.
 */
export async function createPriceList(
  ctx: PricingCtx,
  input: CreatePriceListInput,
): Promise<{ publicId: string }> {
  const name = input.name.trim()
  if (name.length === 0) throw new PricingError("INVALID_INPUT", "list name cannot be empty")
  if (!PRICE_LIST_TYPES.includes(input.type)) {
    throw new PricingError("INVALID_INPUT", `invalid list type: ${input.type}`)
  }
  const priority = input.priority ?? 0
  if (!Number.isSafeInteger(priority)) throw new PricingError("INVALID_INPUT", "invalid priority")
  assertCurrency(input.currency)
  assertWindow(input.startsAt, input.endsAt)

  const p = ctx.platform
  try {
    const publicId = await insertWithPublicId(
      p,
      (publicId) => [
        p.db
          .insert(priceLists)
          .values({
            publicId,
            name,
            channelId: ctx.channel.id,
            currency: input.currency,
            type: input.type,
            priority,
            startsAt: input.startsAt ?? null,
            endsAt: input.endsAt ?? null,
            includesTax: input.includesTax,
            createdAt: ctx.now,
            updatedAt: ctx.now,
          })
          .toSQL(),
        auditStatement(
          p.db,
          {
            actor: auditActorOf(ctx),
            action: "prices:write",
            entityType: "price_list",
            entityPublicId: publicId,
            channelId: ctx.channel.id,
            after: { publicId, name, currency: input.currency, type: input.type, priority },
            requestId: ctx.requestId,
          },
          ctx.now,
        ),
        // The first `base` list becomes the channel's default: the catalog index prices products
        // from it, so a channel without one shows "Price on request" while the cart still prices.
        ...(input.type === "base"
          ? [
              p.db
                .update(channels)
                .set({
                  defaultPriceListId: sql`(SELECT id FROM price_lists WHERE public_id = ${publicId})`,
                })
                .where(and(eq(channels.id, ctx.channel.id), isNull(channels.defaultPriceListId)))
                .toSQL(),
            ]
          : []),
      ],
      { prefix: PUBLIC_ID_PREFIXES.price_lists },
    )
    return { publicId }
  } catch (error) {
    mapPricingWriteError(error)
  }
}
