import { shippingMethods } from "@openmers/db"
import { eq } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  mapShippingMethodWriteError,
  normalizeCheckerCode,
  resolvePickupLocationId,
  resolveTaxCategoryId,
  resolveZoneId,
  shippingMethodChangedJob,
  shippingMethodExistsGuard,
  validateCalculator,
} from "./statements"
import {
  auditActorOf,
  type ShippingMethodAdminCtx,
  ShippingMethodAdminError,
  type UpdateShippingMethodInput,
} from "./types"

/**
 * Update: every reference is resolved and the effective calculator pair is validated before the write.
 * There is no version column on `shipping_methods`, so the update is last-write-wins; a concurrently
 * deleted row writes nothing and returns `NOT_FOUND`.
 */
export async function updateShippingMethod(
  ctx: ShippingMethodAdminCtx,
  input: UpdateShippingMethodInput,
): Promise<{ publicId: string }> {
  const p = ctx.platform
  const patch = input.patch
  const row = (
    await p.db
      .select()
      .from(shippingMethods)
      .where(eq(shippingMethods.publicId, input.publicId))
      .limit(1)
  )[0]
  if (!row) throw new ShippingMethodAdminError("NOT_FOUND", "shipping method not found")

  const update: Partial<typeof shippingMethods.$inferInsert> = {}
  if (patch.name !== undefined) {
    const name = patch.name.trim()
    if (name.length === 0) {
      throw new ShippingMethodAdminError("INVALID_INPUT", "name cannot be empty")
    }
    update.name = name
  }
  if (patch.zoneId !== undefined) update.zoneId = await resolveZoneId(p.db, patch.zoneId)
  if (patch.taxCategoryCode !== undefined) {
    update.taxCategoryId = await resolveTaxCategoryId(p.db, patch.taxCategoryCode)
  }
  if (patch.pickupLocationId !== undefined) {
    update.pickupLocationId = await resolvePickupLocationId(p.db, patch.pickupLocationId)
  }
  if (patch.checkerCode !== undefined) {
    update.checkerCode = normalizeCheckerCode(patch.checkerCode)
  }
  if (patch.checkerArgs !== undefined) update.checkerArgs = patch.checkerArgs
  if (patch.calculatorCode !== undefined || patch.calculatorArgs !== undefined) {
    const code =
      patch.calculatorCode !== undefined ? patch.calculatorCode.trim() : row.calculatorCode
    if (code.length === 0) {
      throw new ShippingMethodAdminError("INVALID_INPUT", "calculator code cannot be empty")
    }
    const args = patch.calculatorArgs !== undefined ? patch.calculatorArgs : row.calculatorArgs
    update.calculatorCode = code
    update.calculatorArgs = validateCalculator(code, args)
  }

  const guard = shippingMethodExistsGuard(input.publicId)
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "shipping_method",
        entityPublicId: input.publicId,
        channelId: ctx.channel.id,
        after: { publicId: input.publicId, fields: Object.keys(update) },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    enqueueStatement(p.db, shippingMethodChangedJob(input.publicId, ctx.requestId), ctx.now, guard),
    p.db
      .update(shippingMethods)
      .set({ ...update, updatedAt: ctx.now })
      .where(eq(shippingMethods.publicId, input.publicId))
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new ShippingMethodAdminError("NOT_FOUND", "shipping method not found")
    }
  } catch (error) {
    if (error instanceof ShippingMethodAdminError) throw error
    mapShippingMethodWriteError(error)
  }
  return { publicId: input.publicId }
}
