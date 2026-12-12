import { orderEvents, orderLines, orderTaxLines } from "@openmers/db"
import { sql } from "drizzle-orm"
import {
  type AtomicStatement,
  affected,
  guardedInsertStatement,
  sqlStatement,
} from "../../../platform"
import { auditStatement } from "../../audit"
import type { CompiledScope } from "../../auth"
import { auditActorOf } from "../../customers/account/auditActor"
import { newPublicId } from "../../ids"
// direct file import: the payments index re-exports the webhook (index-to-index cycle)
import { paymentStatusSql } from "../../payments/state/derivePaymentState"
import { lowStockConfig } from "../../stock"
import { fulfillmentStatusSql } from "../derived/refreshDerivedState"
import type { OrderAdminCtx } from "../transitions/transitionOrder"
import { OrderError } from "../types"
import { loadAmendmentFacts } from "./amendmentFacts"
import { planAmendment, stockGuard, stockStatements } from "./amendmentPlan"
import { buildAmendment } from "./buildAmendment"
import { loadAmendmentInput } from "./loadAmendmentInput"
import type { AmendmentEdit, AmendmentPreview } from "./types"

export type ApplyAmendmentInput = {
  orderPublicId: string
  /** `orders.updated_at` returned by the preview; a stale value is a conflict. */
  expectedVersion: number
  edits: readonly AmendmentEdit[]
  /** Admin record-level policy; absent means unrestricted. */
  scope?: CompiledScope
}

export type ApplyAmendmentResult = {
  /** `false` when this request was already applied (same `requestId`). */
  applied: boolean
  /** New `orders.updated_at` after a write, or the current one on an idempotent replay. */
  version: number
  preview: AmendmentPreview
}

const lineIdOf = (publicId: string) =>
  sql`(SELECT "id" FROM "order_lines" WHERE "public_id" = ${publicId})`

/**
 * Applies an amendment (07-siparis §4) in one `atomic()`: line quantities/removals/additions, their
 * tax lines, the reserved stock, the order totals and one `orders:amend` audit row plus an
 * `amended` order event.
 *
 * The write is optimistic: the audit row is written first, bound to `orders.updated_at =
 * expectedVersion` and to enough stock; every other statement follows that row, so a concurrent
 * change or short stock writes nothing and reports a conflict. The same `requestId` is idempotent
 * (`applied: false`, no second row). Line-level blockers come from `buildAmendment`; cases whose
 * totals or stock would go wrong are refused by `planAmendment`. Shipping is kept as charged.
 */
export async function applyAmendment(
  ctx: OrderAdminCtx,
  input: ApplyAmendmentInput,
): Promise<ApplyAmendmentResult> {
  const loaded = await loadAmendmentInput(ctx.platform, {
    orderPublicId: input.orderPublicId,
    channelId: ctx.channelId,
    now: ctx.now,
    edits: input.edits,
    scope: input.scope,
  })
  if (!loaded) throw new OrderError("NOT_FOUND", "order not found")
  const preview = buildAmendment(loaded)

  const facts = await loadAmendmentFacts(ctx.platform, {
    orderPublicId: input.orderPublicId,
    channelId: ctx.channelId,
    requestId: ctx.requestId,
    addIds: input.edits.flatMap((edit) => (edit.kind === "add" ? [edit.variantId] : [])),
  })
  if (!facts) throw new OrderError("NOT_FOUND", "order not found")
  const { orderId, version } = facts

  if (facts.replayed) return { applied: false, version, preview }
  if (version !== input.expectedVersion) {
    throw new OrderError("CONFLICT", "order changed; reload the preview and retry")
  }
  if (preview.blockers.length > 0) {
    throw new OrderError(
      "CONFLICT",
      `amendment blocked: ${preview.blockers.map((blocker) => blocker.code).join(", ")}`,
    )
  }
  const plan = planAmendment(facts, preview)

  const won = sql`EXISTS (SELECT 1 FROM "orders" WHERE "id" = ${orderId}
      AND "updated_at" = ${version})
    AND NOT EXISTS (SELECT 1 FROM "audit_log"
      WHERE "request_id" = ${ctx.requestId} AND "action" = 'orders:amend'
        AND "entity_public_id" = ${input.orderPublicId})
    AND ${stockGuard(plan, facts)}`
  const auditPublicId = newPublicId("aud_")
  // the audit row is written first under every guard; the rest only follows it
  const applied = sql`EXISTS (SELECT 1 FROM "audit_log" WHERE "public_id" = ${auditPublicId})`
  const statements: AtomicStatement[] = [
    auditStatement(
      ctx.platform.db,
      {
        publicId: auditPublicId,
        actor: auditActorOf(ctx.actor),
        action: "orders:amend",
        entityType: "order",
        entityPublicId: input.orderPublicId,
        channelId: ctx.channelId,
        before: preview.totals.before,
        after: { totals: preview.totals.after, edits: input.edits },
        requestId: ctx.requestId,
      },
      ctx.now,
      won,
    ),
    ...stockStatements(plan, facts, ctx.now, applied, {
      ...lowStockConfig(ctx.platform.db, ctx.channelId, ctx.now),
    }),
  ]
  const unitFactors = new Map(loaded.lines.map((line) => [line.lineId, line.unitFactor]))
  const addedLocations = [...plan.addedLocations]

  for (const line of preview.lines) {
    if (line.change === "unchanged" || !line.after) {
      if (line.change === "removed" && line.lineId) {
        statements.push(
          sqlStatement(sql`DELETE FROM "order_tax_lines"
            WHERE "order_line_id" = ${lineIdOf(line.lineId)} AND ${applied}`),
          sqlStatement(sql`DELETE FROM "order_lines"
            WHERE "public_id" = ${line.lineId} AND ${applied}`),
        )
      }
      continue
    }
    if (line.change === "added") {
      const variant = loaded.variants.find((item) => item.variantId === line.variantId)
      if (!variant) continue
      const publicId = newPublicId("itm_")
      statements.push(
        guardedInsertStatement(
          orderLines,
          {
            publicId,
            orderId,
            variantId: sql`(SELECT "id" FROM "product_variants"
              WHERE "public_id" = ${line.variantId})`,
            name: line.name,
            sku: line.sku ?? "",
            unitPriceNet: line.after.unitPriceNet,
            unitPriceGross: line.after.unitPriceGross,
            baseUnitPrice: line.after.unitPriceGross,
            surcharge: 0,
            quantity: line.after.quantity,
            stockUnits: sql`${line.after.quantity} * (SELECT "unit_factor"
              FROM "product_variants" WHERE "public_id" = ${line.variantId})`,
            locationId: addedLocations.shift() ?? null,
            fulfillmentType: sql`(SELECT "fulfillment_type" FROM "product_variants"
              WHERE "public_id" = ${line.variantId})`,
          },
          applied,
        ),
      )
      if (line.afterAmount && (line.afterAmount.tax > 0 || variant.taxRateBp > 0)) {
        statements.push(
          guardedInsertStatement(
            orderTaxLines,
            {
              orderId,
              orderLineId: lineIdOf(publicId),
              rateBp: variant.taxRateBp,
              amount: line.afterAmount.tax,
              taxCategory: sql`(SELECT tc."code" FROM "tax_categories" tc
                JOIN "product_variants" v ON v."tax_category_id" = tc."id"
                WHERE v."public_id" = ${line.variantId})`,
            },
            applied,
          ),
        )
      }
      continue
    }
    if (!line.lineId) continue
    const unitFactor = unitFactors.get(line.lineId) ?? 1
    statements.push(
      sqlStatement(sql`UPDATE "order_lines"
        SET "quantity" = ${line.after.quantity},
          "stock_units" = ${line.after.quantity * unitFactor}
        WHERE "public_id" = ${line.lineId} AND ${applied}`),
    )
    const taxDelta = (line.afterAmount?.tax ?? 0) - (line.beforeAmount?.tax ?? 0)
    if (taxDelta !== 0) {
      statements.push(
        sqlStatement(sql`UPDATE "order_tax_lines" SET "amount" = "amount" + ${taxDelta}
          WHERE "order_line_id" = ${lineIdOf(line.lineId)} AND ${applied}`),
      )
    }
  }

  const deltaNet = preview.totals.after.net - preview.totals.before.net
  const deltaTax = preview.totals.after.tax - preview.totals.before.tax
  const deltaGross = preview.totals.after.gross - preview.totals.before.gross
  statements.push(
    guardedInsertStatement(
      orderEvents,
      {
        orderId,
        kind: "amended",
        actor: { type: ctx.actor.type, id: ctx.actor.id },
        data: { edits: input.edits, totals: preview.totals },
        createdAt: ctx.now,
      },
      applied,
    ),
    sqlStatement(sql`UPDATE "orders"
      SET "subtotal_net" = "subtotal_net" + ${deltaNet},
        "tax_total" = "tax_total" + ${deltaTax},
        "total_gross" = "total_gross" + ${deltaGross},
        "updated_at" = ${ctx.now}
      WHERE "id" = ${orderId} AND ${applied}`),
    // cached statuses follow the new total and line set
    sqlStatement(sql`UPDATE "orders" SET "payment_status" = ${paymentStatusSql(orderId)},
        "fulfillment_status" = ${fulfillmentStatusSql(orderId)}
      WHERE "id" = ${orderId} AND ${applied}`),
  )

  if (affected(await ctx.platform.atomic(statements), 0))
    return { applied: true, version: ctx.now, preview }

  const [replay = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT 1 FROM "audit_log"
      WHERE "request_id" = ${ctx.requestId} AND "action" = 'orders:amend'
        AND "entity_public_id" = ${input.orderPublicId} LIMIT 1`),
  ])
  if (replay.length > 0) return { applied: false, version, preview }
  throw new OrderError("CONFLICT", "order or stock changed; reload the preview and retry")
}
