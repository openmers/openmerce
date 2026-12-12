import { promotionChannels, promotions } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { Db } from "../../../platform"
import { auditStatement } from "../../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { enqueueStatement } from "../../outbox"
import {
  mapPromotionWriteError,
  promotionChangedJob,
  promotionChannelStatements,
} from "./statements"
import { auditActorOf, type PromotionAdminCtx, PromotionAdminError } from "./types"

const MAX_CODE = 100
const MAX_NAME = 200

/** Smallest free `-COPY`, `-COPY-2`, ... coupon code; the unique index stays the last gate. */
async function copyCouponCode(db: Db, code: string): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    const suffix = attempt === 1 ? "-COPY" : `-COPY-${attempt}`
    const candidate = `${code.slice(0, MAX_CODE - suffix.length)}${suffix}`
    const taken = await db
      .select({ id: promotions.id })
      .from(promotions)
      .where(eq(promotions.couponCode, candidate))
      .limit(1)
    if (taken.length === 0) return candidate
  }
}

/**
 * Disabled copy of a promotion in one `atomic()`: name gets " (copy)", a coupon code a free `-COPY`
 * suffix; usage counters are not copied. Rules, window, limits and channel links are copied.
 */
export async function duplicatePromotion(
  ctx: PromotionAdminCtx,
  input: { publicId: string },
): Promise<{ publicId: string; version: number }> {
  const db = ctx.platform.db
  const source = (
    await db.select().from(promotions).where(eq(promotions.publicId, input.publicId)).limit(1)
  )[0]
  if (!source) throw new PromotionAdminError("NOT_FOUND", "promotion not found")
  const channelIds = (
    await db
      .select({ channelId: promotionChannels.channelId })
      .from(promotionChannels)
      .where(eq(promotionChannels.promotionId, source.id))
  ).map((row) => row.channelId)
  const name = `${source.name.slice(0, MAX_NAME - 7)} (copy)`
  const couponCode = source.couponCode ? await copyCouponCode(db, source.couponCode) : null

  const build = (publicId: string) => [
    db
      .insert(promotions)
      .values({
        publicId,
        name,
        startsAt: source.startsAt,
        endsAt: source.endsAt,
        enabled: false,
        priority: source.priority,
        couponCode,
        usageLimit: source.usageLimit,
        perCustomerLimit: source.perCustomerLimit,
        used: 0,
        conditions: source.conditions,
        actions: source.actions,
        stackable: source.stackable,
        applyToContract: source.applyToContract,
        version: 0,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    ...promotionChannelStatements(publicId, channelIds, ctx.now),
    auditStatement(
      db,
      {
        actor: auditActorOf(ctx),
        action: "promotions:write",
        entityType: "promotion",
        entityPublicId: publicId,
        channelId: ctx.channel.id,
        after: { publicId, name, duplicatedFrom: source.publicId, channels: channelIds },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
    enqueueStatement(db, promotionChangedJob(publicId, ctx.requestId), ctx.now),
  ]

  try {
    const publicId = await insertWithPublicId(ctx.platform, build, {
      prefix: PUBLIC_ID_PREFIXES.promotions,
    })
    return { publicId, version: 0 }
  } catch (error) {
    mapPromotionWriteError(error)
  }
}
