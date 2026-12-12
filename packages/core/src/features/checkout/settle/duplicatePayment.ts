import { orderEvents, payments } from "@openmers/db"
import { sql } from "drizzle-orm"
import {
  type AtomicStatement,
  guardedInsertStatement,
  type Platform,
  sqlStatement,
} from "../../../platform"
import { auditStatement } from "../../audit"
import { newPublicId } from "../../ids"
import { refreshDerivedState } from "../../orders/derived/refreshDerivedState"
import { enqueueStatement } from "../../outbox"
import { derivePaymentState, type PaymentState } from "../../payments/state/derivePaymentState"
import { CheckoutError } from "../types"
import type { SettleCtx, SettleInput, SettlePayment } from "./settle"

export type SecondPaymentReservation = { methodId: number; channelId: number }

type OrderFacts = { id: number; totalGross: number; duplicate: boolean }

/**
 * P6: a different successful payment on an already-settled reservation is real money and is
 * recorded against the existing order. The `(method, reference)` unique index plus the `EXISTS`
 * guard make a duplicate delivery a no-op: only the call that inserts the payment writes the
 * event, outbox and audit rows. No automatic refund (a human decides); `payment.duplicate` is the
 * notification hook.
 */
export async function recordSecondPayment(
  ctx: SettleCtx,
  res: SecondPaymentReservation,
  input: SettleInput,
  orderPublicId: string,
): Promise<void> {
  const pay = input.payment
  if (!pay || pay.reference === null) return
  const reference = pay.reference
  const methodId = pay.methodId ?? res.methodId
  const facts = await loadOrderFacts(ctx.platform, methodId, reference, orderPublicId)
  if (!facts) return
  if (facts.duplicate) {
    if (pay.state === "settled") await upgradeAuthorized(ctx, facts.id, methodId, reference, pay)
    return
  }
  const factsRows = await loadPayments(ctx.platform, orderPublicId)
  const derived = derivePaymentState(facts.totalGross, [
    ...factsRows,
    { state: pay.state, amount: pay.amount, refunded: 0 },
  ])
  const paymentPublicId = newPublicId("pay_")
  const notRecorded = sql`NOT EXISTS (SELECT 1 FROM "payments"
    WHERE "payment_method_id" = ${methodId} AND "provider_reference" = ${reference})`
  const mine = sql`EXISTS (SELECT 1 FROM "payments" WHERE "public_id" = ${paymentPublicId})`
  const insert = guardedInsertStatement(
    payments,
    {
      publicId: paymentPublicId,
      orderId: facts.id,
      paymentMethodId: methodId,
      amount: pay.amount,
      currency: pay.currency,
      state: pay.state,
      providerReference: reference,
      statementDescriptor: pay.statementDescriptor ?? null,
      createdAt: ctx.now,
      updatedAt: ctx.now,
    },
    notRecorded,
  )
  const payload = {
    order: orderPublicId,
    payment: paymentPublicId,
    amount: pay.amount,
    currency: pay.currency,
  }
  const stmts: AtomicStatement[] = [
    { ...insert, sql: `${insert.sql} on conflict do nothing` },
    sqlStatement(sql`UPDATE "orders" SET "payment_status" = ${derived}, "updated_at" = ${ctx.now}
      WHERE "public_id" = ${orderPublicId} AND ${mine}`),
    guardedInsertStatement(
      orderEvents,
      { orderId: facts.id, kind: "payment.duplicate", data: payload, createdAt: ctx.now },
      mine,
    ),
    enqueueStatement(
      ctx.platform.db,
      { kind: "event", event: "payment.duplicate", payload },
      ctx.now,
      mine,
    ),
    auditStatement(
      ctx.platform.db,
      {
        actor: { type: "system" },
        action: "payment:duplicate",
        entityType: "order",
        entityPublicId: orderPublicId,
        channelId: res.channelId,
        after: payload,
      },
      ctx.now,
      mine,
    ),
  ]
  await ctx.platform.atomic(stmts)
}

/**
 * A capture event for a payment recorded as authorized: `authorized → settled` plus the cached order
 * payment status. Never downgrades; a repeat (already settled) is a no-op. The amount and currency
 * must match the recorded authorization.
 */
async function upgradeAuthorized(
  ctx: SettleCtx,
  orderId: number,
  methodId: number,
  reference: string,
  pay: SettlePayment,
): Promise<void> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT "id", "state", "amount", "currency" FROM "payments"
      WHERE "order_id" = ${orderId} AND "payment_method_id" = ${methodId}
        AND "provider_reference" = ${reference}`),
  ])
  const row = rows[0]
  if (!row || String(row.state) !== "authorized") return
  if (Number(row.amount) !== pay.amount || String(row.currency) !== pay.currency) {
    throw new CheckoutError("PAYMENT_MISMATCH", "captured payment does not match the authorization")
  }
  await ctx.platform.atomic([
    sqlStatement(sql`UPDATE "payments" SET "state" = 'settled', "updated_at" = ${ctx.now}
      WHERE "id" = ${Number(row.id)} AND "state" = 'authorized'`),
    refreshDerivedState(orderId, ctx.now),
  ])
}

async function loadOrderFacts(
  platform: Pick<Platform, "batch">,
  methodId: number,
  reference: string,
  orderPublicId: string,
): Promise<OrderFacts | null> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT o."id", o."total_gross",
        EXISTS (SELECT 1 FROM "payments" p WHERE p."order_id" = o."id"
          AND p."payment_method_id" = ${methodId} AND p."provider_reference" = ${reference})
          AS "duplicate"
      FROM "orders" o WHERE o."public_id" = ${orderPublicId}`),
  ])
  const r = rows[0]
  if (!r) return null
  return {
    id: Number(r.id),
    totalGross: Number(r.total_gross),
    duplicate: Number(r.duplicate) === 1,
  }
}

async function loadPayments(
  platform: Pick<Platform, "batch">,
  orderPublicId: string,
): Promise<{ state: PaymentState; amount: number; refunded: number }[]> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT "state", "amount",
        "refunded_amount" + "external_refunded_amount" AS "refunded"
      FROM "payments" WHERE "order_id" =
        (SELECT "id" FROM "orders" WHERE "public_id" = ${orderPublicId})`),
  ])
  return rows.map((r) => ({
    state: String(r.state) as PaymentState,
    amount: Number(r.amount),
    refunded: Number(r.refunded),
  }))
}
