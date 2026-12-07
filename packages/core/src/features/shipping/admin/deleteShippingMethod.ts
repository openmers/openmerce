import { carts, orderShippingLines, shippingMethodChannels, shippingMethods } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected, type Db } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  mapShippingMethodWriteError,
  shippingMethodChangedJob,
  shippingMethodExistsGuard,
  shippingMethodIdByPublicId,
} from "./statements"
import { auditActorOf, type ShippingMethodAdminCtx, ShippingMethodAdminError } from "./types"

async function countReferences(db: Db, shippingMethodId: number): Promise<number> {
  const [cartRows = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(carts)
    .where(eq(carts.shippingMethodId, shippingMethodId))
  const [lineRows = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(orderShippingLines)
    .where(eq(orderShippingLines.shippingMethodId, shippingMethodId))
  return Number(cartRows.n) + Number(lineRows.n)
}

async function classifyDeleteMiss(db: Db, publicId: string): Promise<never> {
  const row = (
    await db
      .select({ id: shippingMethods.id })
      .from(shippingMethods)
      .where(eq(shippingMethods.publicId, publicId))
      .limit(1)
  )[0]
  if (!row) throw new ShippingMethodAdminError("NOT_FOUND", "shipping method not found")
  if ((await countReferences(db, row.id)) > 0) {
    throw new ShippingMethodAdminError(
      "CONFLICT",
      "shipping method is in use: remove it from channels instead of deleting",
    )
  }
  throw new ShippingMethodAdminError("CONFLICT", "shipping method could not be deleted")
}

/**
 * Hard delete guarded by "no cart and no order shipping line references it": a method that was ever
 * selected is kept. Channel links are removed first, then the method.
 */
export async function deleteShippingMethod(
  ctx: ShippingMethodAdminCtx,
  input: { publicId: string },
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const shippingMethodId = shippingMethodIdByPublicId(input.publicId)
  const unused = sql`NOT EXISTS (SELECT 1 FROM ${carts}
      WHERE ${carts.shippingMethodId} = ${shippingMethodId})
    AND NOT EXISTS (SELECT 1 FROM ${orderShippingLines}
      WHERE ${orderShippingLines.shippingMethodId} = ${shippingMethodId})`
  const guard = sql`${shippingMethodExistsGuard(input.publicId)} AND ${unused}`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "shipping_method",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    enqueueStatement(p.db, shippingMethodChangedJob(input.publicId, ctx.requestId), ctx.now, guard),
    p.db
      .delete(shippingMethodChannels)
      .where(sql`${shippingMethodChannels.shippingMethodId} = ${shippingMethodId} AND ${guard}`)
      .toSQL(),
    p.db
      .delete(shippingMethods)
      .where(and(eq(shippingMethods.publicId, input.publicId), guard))
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) await classifyDeleteMiss(p.db, input.publicId)
  } catch (error) {
    if (error instanceof ShippingMethodAdminError) throw error
    mapShippingMethodWriteError(error)
  }
  return { publicId: input.publicId }
}
