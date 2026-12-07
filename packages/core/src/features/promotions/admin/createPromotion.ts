import { promotionChannels, promotions } from "@openmers/db"
import { sql } from "drizzle-orm"
import { guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { enqueueStatement } from "../../outbox"
import {
  actionDefs,
  assertLimit,
  assertPriority,
  assertPromotionWindow,
  conditionDefs,
  mapPromotionWriteError,
  normalizeCouponCode,
  promotionChangedJob,
  promotionIdByPublicId,
  validateRules,
} from "./statements"
import {
  auditActorOf,
  type CreatePromotionInput,
  type PromotionAdminCtx,
  PromotionAdminError,
} from "./types"

/**
 * Promotion + default channel link + audit + `promotion.changed` in one `atomic()`. A new promotion is
 * linked to the caller's channel; use `setPromotionChannels` for other channels or an empty set.
 */
export async function createPromotion(
  ctx: PromotionAdminCtx,
  input: CreatePromotionInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  const name = input.name.trim()
  if (name.length === 0) throw new PromotionAdminError("INVALID_INPUT", "name cannot be empty")
  if (input.publicId !== undefined && input.publicId.trim().length === 0) {
    throw new PromotionAdminError("INVALID_INPUT", "public id cannot be empty")
  }
  assertPromotionWindow(input.startsAt, input.endsAt)
  assertLimit(input.usageLimit, "usage limit")
  assertLimit(input.perCustomerLimit, "per-customer limit")
  assertPriority(input.priority)
  const conditions = validateRules(input.conditions ?? [], conditionDefs(), "condition")
  const actions = validateRules(input.actions ?? [], actionDefs(), "action")

  const build = (publicId: string) => [
    p.db
      .insert(promotions)
      .values({
        publicId,
        name,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        enabled: input.enabled ?? true,
        priority: input.priority ?? 0,
        couponCode: normalizeCouponCode(input.couponCode),
        usageLimit: input.usageLimit ?? null,
        perCustomerLimit: input.perCustomerLimit ?? null,
        conditions,
        actions,
        stackable: input.stackable ?? false,
        applyToContract: input.applyToContract ?? false,
        version: 0,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    guardedInsertStatement(
      promotionChannels,
      {
        promotionId: promotionIdByPublicId(publicId),
        channelId: ctx.channel.id,
        createdAt: ctx.now,
      },
      sql`1 = 1`,
    ),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "promotions:write",
        entityType: "promotion",
        entityPublicId: publicId,
        channelId: ctx.channel.id,
        after: { publicId, name, channels: [ctx.channel.id] },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
    enqueueStatement(p.db, promotionChangedJob(publicId, ctx.requestId), ctx.now),
  ]

  try {
    if (input.publicId) {
      await p.atomic(build(input.publicId))
      return { publicId: input.publicId, version: 0 }
    }
    const publicId = await insertWithPublicId(p, build, {
      prefix: PUBLIC_ID_PREFIXES.promotions,
    })
    return { publicId, version: 0 }
  } catch (error) {
    mapPromotionWriteError(error)
  }
}
