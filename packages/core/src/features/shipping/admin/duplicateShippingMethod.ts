import { shippingMethods } from "@openmers/db"
import { eq } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { enqueueStatement } from "../../outbox"
import { mapShippingMethodWriteError, shippingMethodChangedJob } from "./statements"
import { auditActorOf, type ShippingMethodAdminCtx, ShippingMethodAdminError } from "./types"

const MAX_NAME = 200

/**
 * Inactive copy of a shipping method in one `atomic()`: zone, checker rules, calculator rates, tax
 * category and pickup location are copied and the name gets " (copy)". No channel links, so it is
 * offered nowhere until assigned.
 */
export async function duplicateShippingMethod(
  ctx: ShippingMethodAdminCtx,
  input: { publicId: string },
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const source = (
    await p.db
      .select()
      .from(shippingMethods)
      .where(eq(shippingMethods.publicId, input.publicId))
      .limit(1)
  )[0]
  if (!source) throw new ShippingMethodAdminError("NOT_FOUND", "shipping method not found")
  const name = `${source.name.slice(0, MAX_NAME - 7)} (copy)`

  const build = (publicId: string) => [
    p.db
      .insert(shippingMethods)
      .values({
        publicId,
        name,
        zoneId: source.zoneId,
        checkerCode: source.checkerCode,
        checkerArgs: source.checkerArgs,
        calculatorCode: source.calculatorCode,
        calculatorArgs: source.calculatorArgs,
        taxCategoryId: source.taxCategoryId,
        pickupLocationId: source.pickupLocationId,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "shipping_method",
        entityPublicId: publicId,
        channelId: ctx.channel.id,
        after: { publicId, name, duplicatedFrom: source.publicId, channels: [] },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
    enqueueStatement(p.db, shippingMethodChangedJob(publicId, ctx.requestId), ctx.now),
  ]

  try {
    const publicId = await insertWithPublicId(p, build, {
      prefix: PUBLIC_ID_PREFIXES.shipping_methods,
    })
    return { publicId }
  } catch (error) {
    mapShippingMethodWriteError(error)
  }
}
