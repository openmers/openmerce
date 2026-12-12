import { priceLists } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../../catalog/products/types"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { mapPricingWriteError, type PricingCtx, PricingError } from "../types"
import { priceListIdByPublicId } from "./statements"

const MAX_NAME = 200

/**
 * Copy of a `sale`/`contract` list of `ctx.channel` in one `atomic()`: settings, targets and every
 * price row are copied and the name gets " (copy)". Prices and targets are copied with
 * `INSERT ... SELECT` inside the database, so list size does not load rows into memory. Lists have
 * no inactive state; the copy prices exactly like the source, so storefront prices do not change
 * until it is edited. A `base` list cannot be copied (one per channel × currency): `CONFLICT`.
 */
export async function duplicatePriceList(
  ctx: PricingCtx,
  input: { publicId: string },
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const source = (
    await p.db
      .select()
      .from(priceLists)
      .where(and(eq(priceLists.publicId, input.publicId), eq(priceLists.channelId, ctx.channel.id)))
      .limit(1)
  )[0]
  if (!source) throw new PricingError("NOT_FOUND", "price list not found")
  if (source.type === "base") {
    throw new PricingError("CONFLICT", "a base price list cannot be duplicated")
  }
  const name = `${source.name.slice(0, MAX_NAME - 7)} (copy)`

  const build = (publicId: string) => {
    const copyId = priceListIdByPublicId(publicId, ctx.channel.id)
    return [
      p.db
        .insert(priceLists)
        .values({
          publicId,
          name,
          channelId: ctx.channel.id,
          currency: source.currency,
          type: source.type,
          priority: source.priority,
          startsAt: source.startsAt,
          endsAt: source.endsAt,
          includesTax: source.includesTax,
          status: source.status,
          fxSourcePriceListId: source.fxSourcePriceListId,
          fxRounding: source.fxRounding,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      sqlStatement(sql`INSERT INTO "price_list_targets"
        ("price_list_id", "customer_group_id", "company_id", "created_at")
        SELECT ${copyId}, "customer_group_id", "company_id", ${ctx.now}
        FROM "price_list_targets" WHERE "price_list_id" = ${source.id}`),
      sqlStatement(sql`INSERT INTO "prices"
        ("price_list_id", "variant_id", "min_qty", "amount", "compare_at_amount", "currency",
         "created_at", "updated_at")
        SELECT ${copyId}, "variant_id", "min_qty", "amount", "compare_at_amount", "currency",
          ${ctx.now}, ${ctx.now}
        FROM "prices" WHERE "price_list_id" = ${source.id}`),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "prices:write",
          entityType: "price_list",
          entityPublicId: publicId,
          channelId: ctx.channel.id,
          after: { publicId, name, duplicatedFrom: source.publicId, type: source.type },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ]
  }

  try {
    const publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.price_lists })
    return { publicId }
  } catch (error) {
    mapPricingWriteError(error)
  }
}
