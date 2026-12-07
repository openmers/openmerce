import { orderAdjustments, promotionChannels, promotions, promotionUsage } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected, type Db } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  mapPromotionWriteError,
  promotionChangedJob,
  promotionExistsGuard,
  promotionIdByPublicId,
} from "./statements"
import { auditActorOf, type PromotionAdminCtx, PromotionAdminError } from "./types"

async function countReferences(db: Db, promotionId: number): Promise<number> {
  const [usage = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(promotionUsage)
    .where(eq(promotionUsage.promotionId, promotionId))
  const [lines = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(orderAdjustments)
    .where(eq(orderAdjustments.promotionId, promotionId))
  return Number(usage.n) + Number(lines.n)
}

async function classifyDeleteMiss(db: Db, publicId: string): Promise<never> {
  const row = (
    await db
      .select({ id: promotions.id })
      .from(promotions)
      .where(eq(promotions.publicId, publicId))
      .limit(1)
  )[0]
  if (!row) throw new PromotionAdminError("NOT_FOUND", "promotion not found")
  if ((await countReferences(db, row.id)) > 0) {
    throw new PromotionAdminError("CONFLICT", "promotion is in use: disable it instead of deleting")
  }
  throw new PromotionAdminError("CONFLICT", "promotion could not be deleted")
}

/**
 * Hard delete guarded by "no `promotion_usage` row and no order adjustment references it": a promotion
 * that has ever been used is disabled, not deleted. Channel links are removed first, then the promotion.
 */
export async function deletePromotion(
  ctx: PromotionAdminCtx,
  input: { publicId: string },
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const promotionId = promotionIdByPublicId(input.publicId)
  const unused = sql`NOT EXISTS (SELECT 1 FROM ${promotionUsage}
      WHERE ${promotionUsage.promotionId} = ${promotionId})
    AND NOT EXISTS (SELECT 1 FROM ${orderAdjustments}
      WHERE ${orderAdjustments.promotionId} = ${promotionId})`
  const guard = sql`${promotionExistsGuard(input.publicId)} AND ${unused}`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "promotions:write",
        entityType: "promotion",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    enqueueStatement(p.db, promotionChangedJob(input.publicId, ctx.requestId), ctx.now, guard),
    p.db
      .delete(promotionChannels)
      .where(sql`${promotionChannels.promotionId} = ${promotionId} AND ${guard}`)
      .toSQL(),
    p.db
      .delete(promotions)
      .where(and(eq(promotions.publicId, input.publicId), guard))
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) await classifyDeleteMiss(p.db, input.publicId)
  } catch (error) {
    mapPromotionWriteError(error)
  }
  return { publicId: input.publicId }
}
