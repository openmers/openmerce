import { shippingMethodChannels, shippingMethods } from "@openmers/db"
import { sql } from "drizzle-orm"
import { guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../../ids"
import { enqueueStatement } from "../../outbox"
import {
  mapShippingMethodWriteError,
  normalizeCheckerCode,
  resolvePickupLocationId,
  resolveTaxCategoryId,
  resolveZoneId,
  shippingMethodChangedJob,
  shippingMethodIdByPublicId,
  validateCalculator,
} from "./statements"
import {
  auditActorOf,
  type CreateShippingMethodInput,
  type ShippingMethodAdminCtx,
  ShippingMethodAdminError,
} from "./types"

/**
 * Shipping method + default channel link + audit + `shipping_method.changed` in one `atomic()`. A new
 * method is linked to the caller's channel; use `setShippingMethodChannels` for other channels or an
 * empty set. Calculator arguments are validated against the built-in calculators and every reference
 * (zone, tax category, pickup location) must exist.
 */
export async function createShippingMethod(
  ctx: ShippingMethodAdminCtx,
  input: CreateShippingMethodInput,
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const name = input.name.trim()
  if (name.length === 0) {
    throw new ShippingMethodAdminError("INVALID_INPUT", "name cannot be empty")
  }
  if (input.publicId !== undefined && input.publicId.trim().length === 0) {
    throw new ShippingMethodAdminError("INVALID_INPUT", "public id cannot be empty")
  }
  const calculatorCode = input.calculatorCode.trim()
  if (calculatorCode.length === 0) {
    throw new ShippingMethodAdminError("INVALID_INPUT", "calculator code cannot be empty")
  }
  const calculatorArgs = validateCalculator(calculatorCode, input.calculatorArgs)
  const zoneId = await resolveZoneId(p.db, input.zoneId)
  const taxCategoryId = await resolveTaxCategoryId(p.db, input.taxCategoryCode)
  const pickupLocationId = await resolvePickupLocationId(p.db, input.pickupLocationId)

  const build = (publicId: string) => [
    p.db
      .insert(shippingMethods)
      .values({
        publicId,
        name,
        zoneId,
        checkerCode: normalizeCheckerCode(input.checkerCode),
        checkerArgs: input.checkerArgs ?? null,
        calculatorCode,
        calculatorArgs,
        taxCategoryId,
        pickupLocationId,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    guardedInsertStatement(
      shippingMethodChannels,
      {
        shippingMethodId: shippingMethodIdByPublicId(publicId),
        channelId: ctx.channel.id,
        createdAt: ctx.now,
      },
      sql`1 = 1`,
    ),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "shipping_method",
        entityPublicId: publicId,
        channelId: ctx.channel.id,
        after: { publicId, name, calculatorCode, channels: [ctx.channel.id] },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
    enqueueStatement(p.db, shippingMethodChangedJob(publicId, ctx.requestId), ctx.now),
  ]

  try {
    if (input.publicId) {
      await p.atomic(build(input.publicId))
      return { publicId: input.publicId }
    }
    const publicId = await insertWithPublicId(p, build, {
      prefix: PUBLIC_ID_PREFIXES.shipping_methods,
    })
    return { publicId }
  } catch (error) {
    mapShippingMethodWriteError(error)
  }
}
