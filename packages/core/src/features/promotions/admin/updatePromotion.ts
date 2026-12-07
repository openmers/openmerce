import { promotions } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  actionDefs,
  assertLimit,
  assertPriority,
  assertPromotionWindow,
  classifyPromotionMiss,
  conditionDefs,
  mapPromotionWriteError,
  normalizeCouponCode,
  promotionChangedJob,
  promotionVersionGuard,
  validateRules,
} from "./statements"
import {
  auditActorOf,
  type PromotionAdminCtx,
  PromotionAdminError,
  type UpdatePromotionInput,
} from "./types"

function promotionPatch(
  input: UpdatePromotionInput["patch"],
): Partial<typeof promotions.$inferInsert> {
  const patch: Partial<typeof promotions.$inferInsert> = {}
  if (input.name !== undefined) {
    const name = input.name.trim()
    if (name.length === 0) throw new PromotionAdminError("INVALID_INPUT", "name cannot be empty")
    patch.name = name
  }
  if (input.startsAt !== undefined) patch.startsAt = input.startsAt
  if (input.endsAt !== undefined) patch.endsAt = input.endsAt
  if (input.enabled !== undefined) patch.enabled = input.enabled
  if (input.priority !== undefined) patch.priority = input.priority
  if (input.couponCode !== undefined) patch.couponCode = normalizeCouponCode(input.couponCode)
  if (input.usageLimit !== undefined) patch.usageLimit = input.usageLimit
  if (input.perCustomerLimit !== undefined) patch.perCustomerLimit = input.perCustomerLimit
  if (input.conditions !== undefined) {
    patch.conditions = validateRules(input.conditions, conditionDefs(), "condition")
  }
  if (input.actions !== undefined) {
    patch.actions = validateRules(input.actions, actionDefs(), "action")
  }
  if (input.stackable !== undefined) patch.stackable = input.stackable
  if (input.applyToContract !== undefined) patch.applyToContract = input.applyToContract
  return patch
}

/**
 * Update: conditional on `version`; audit/outbox are bound to the old version and the version-bumping
 * `UPDATE` is the last statement, so a race-losing call writes nothing and returns `CONFLICT`.
 */
export async function updatePromotion(
  ctx: PromotionAdminCtx,
  input: UpdatePromotionInput,
): Promise<{ publicId: string; version: number }> {
  const p = ctx.platform
  assertPromotionWindow(input.patch.startsAt, input.patch.endsAt)
  assertLimit(input.patch.usageLimit, "usage limit")
  assertLimit(input.patch.perCustomerLimit, "per-customer limit")
  assertPriority(input.patch.priority)
  const patch = promotionPatch(input.patch)
  const next = input.version + 1
  const guard = promotionVersionGuard(input.publicId, input.version)
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "promotions:write",
        entityType: "promotion",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, version: next, fields: Object.keys(patch) },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    enqueueStatement(p.db, promotionChangedJob(input.publicId, ctx.requestId), ctx.now, guard),
    p.db
      .update(promotions)
      .set({ ...patch, version: sql`${promotions.version} + 1`, updatedAt: ctx.now })
      .where(and(eq(promotions.publicId, input.publicId), eq(promotions.version, input.version)))
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) await classifyPromotionMiss(p.db, input.publicId)
  } catch (error) {
    mapPromotionWriteError(error)
  }
  return { publicId: input.publicId, version: next }
}
