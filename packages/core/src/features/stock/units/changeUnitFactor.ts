import { productVariants } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../../catalog/products/types"
import { type StockCtx, StockError } from "../types"

export type ChangeUnitFactorInput = {
  variantPublicId: string
  /** Bundle factor; at least 1 (04-stok §8). */
  unitFactor: number
}

/**
 * Guard for "no open reservation and no order for this variant". The allocation is the JSON
 * array written by checkout (`[{ variantId, locationId, quantity }]`); only `active` and
 * `payment_pending` reservations still own stock. A cancelled order no longer reserves, so it
 * does not count. This mirrors the open-reservation/order rule used by `auditReserved`.
 */
function noOpenReferenceGuard(variantId: number): SQL {
  return sql`NOT EXISTS (
      SELECT 1 FROM "checkout_reservations" r, json_each(r."snapshot", '$.allocation') a
      WHERE r."status" IN ('active', 'payment_pending')
        AND json_extract(a."value", '$.variantId') = ${variantId}
    )
    AND NOT EXISTS (
      SELECT 1 FROM "order_lines" ol
      JOIN "orders" o ON o."id" = ol."order_id"
      WHERE o."state" <> 'cancelled' AND ol."variant_id" = ${variantId}
    )`
}

/**
 * Changes a variant's `unit_factor` (04-stok §8). The write is conditional: when the variant has an
 * open reservation or an order line in a non-cancelled order, nothing is written and the call fails
 * with `CONFLICT`, because those rows computed their stock units with the old factor. Setting the
 * same value is a no-op; an unknown or deleted variant is `NOT_FOUND`.
 */
export async function changeUnitFactor(ctx: StockCtx, input: ChangeUnitFactorInput): Promise<void> {
  const { unitFactor } = input
  if (!Number.isSafeInteger(unitFactor) || unitFactor < 1) {
    throw new StockError("INVALID_INPUT", "unit factor must be an integer of at least 1")
  }
  const p = ctx.platform
  const variant = (
    await p.db
      .select({ id: productVariants.id, unitFactor: productVariants.unitFactor })
      .from(productVariants)
      .where(
        sql`${productVariants.publicId} = ${input.variantPublicId}
          AND ${productVariants.deletedAt} IS NULL`,
      )
      .limit(1)
  )[0]
  if (!variant) throw new StockError("NOT_FOUND", "variant not found")
  if (variant.unitFactor === unitFactor) return

  // The audit row is inserted after the update in the same transaction. Its guard checks the written
  // value itself, so a no-write conflict adds no row; column references stay inside a subquery because
  // an `INSERT ... SELECT` has no `product_variants` in scope.
  const auditGuard = sql`EXISTS (
      SELECT 1 FROM "product_variants" pv
      WHERE pv."id" = ${variant.id} AND pv."unit_factor" = ${unitFactor}
    )
    AND ${noOpenReferenceGuard(variant.id)}`
  const update = p.db
    .update(productVariants)
    .set({
      unitFactor,
      version: sql`${productVariants.version} + 1`,
      updatedAt: ctx.now,
    })
    .where(
      sql`${productVariants.id} = ${variant.id}
        AND ${productVariants.unitFactor} <> ${unitFactor}
        AND ${noOpenReferenceGuard(variant.id)}`,
    )
    .toSQL()
  const audit = auditStatement(
    p.db,
    {
      actor: auditActorOf(ctx),
      action: "stock:write",
      entityType: "product_variant",
      entityPublicId: input.variantPublicId,
      channelId: ctx.channel.id,
      before: { unitFactor: variant.unitFactor },
      after: { unitFactor },
      requestId: ctx.requestId,
    },
    ctx.now,
    auditGuard,
  )
  const [changed] = await p.atomic([update, audit])
  if (!changed) {
    throw new StockError(
      "CONFLICT",
      "unit factor cannot change while an open reservation or order exists",
    )
  }
}
