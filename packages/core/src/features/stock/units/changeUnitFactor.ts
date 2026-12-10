import { productVariants } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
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
    throw new StockError("INVALID_INPUT", "birim çarpanı en az 1 tamsayı olmalı")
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
  if (!variant) throw new StockError("NOT_FOUND", "varyant bulunamadı")
  if (variant.unitFactor === unitFactor) return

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
  const [changed] = await p.atomic([update])
  if (!changed) {
    throw new StockError(
      "CONFLICT",
      "açık rezervasyon veya sipariş varken birim çarpanı değiştirilemez",
    )
  }
}
