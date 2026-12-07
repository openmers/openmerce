import {
  checkoutReservations,
  paymentMethodChannels,
  paymentMethods,
  payments,
  pendingPayments,
} from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected, type Db } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  mapPaymentMethodWriteError,
  paymentMethodChangedJob,
  paymentMethodExistsGuard,
  paymentMethodIdByCode,
} from "./statements"
import { auditActorOf, type PaymentMethodAdminCtx, PaymentMethodAdminError } from "./types"

async function countReferences(db: Db, paymentMethodId: number): Promise<number> {
  const [paid = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(payments)
    .where(eq(payments.paymentMethodId, paymentMethodId))
  const [pending = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(pendingPayments)
    .where(eq(pendingPayments.paymentMethodId, paymentMethodId))
  const [reserved = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(checkoutReservations)
    .where(eq(checkoutReservations.paymentMethodId, paymentMethodId))
  return Number(paid.n) + Number(pending.n) + Number(reserved.n)
}

async function classifyDeleteMiss(db: Db, code: string): Promise<never> {
  const row = (
    await db
      .select({ id: paymentMethods.id })
      .from(paymentMethods)
      .where(eq(paymentMethods.code, code))
      .limit(1)
  )[0]
  if (!row) throw new PaymentMethodAdminError("NOT_FOUND", "payment method not found")
  if ((await countReferences(db, row.id)) > 0) {
    throw new PaymentMethodAdminError(
      "CONFLICT",
      "payment method is in use: disable it instead of deleting",
    )
  }
  throw new PaymentMethodAdminError("CONFLICT", "payment method could not be deleted")
}

/**
 * Hard delete guarded by "no payment, pending payment or checkout reservation references it": a method
 * that was ever selected is kept and disabled instead. Channel links are removed first, then the row.
 */
export async function deletePaymentMethod(
  ctx: PaymentMethodAdminCtx,
  input: { code: string },
): Promise<{ code: string }> {
  const p = ctx.platform
  const paymentMethodId = paymentMethodIdByCode(input.code)
  const unused = sql`NOT EXISTS (SELECT 1 FROM ${payments}
      WHERE ${payments.paymentMethodId} = ${paymentMethodId})
    AND NOT EXISTS (SELECT 1 FROM ${pendingPayments}
      WHERE ${pendingPayments.paymentMethodId} = ${paymentMethodId})
    AND NOT EXISTS (SELECT 1 FROM ${checkoutReservations}
      WHERE ${checkoutReservations.paymentMethodId} = ${paymentMethodId})`
  const guard = sql`${paymentMethodExistsGuard(input.code)} AND ${unused}`
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "payment_method",
        entityPublicId: input.code,
        channelId: ctx.channel.id,
        after: { code: input.code, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    enqueueStatement(p.db, paymentMethodChangedJob(input.code, ctx.requestId), ctx.now, guard),
    p.db
      .delete(paymentMethodChannels)
      .where(sql`${paymentMethodChannels.paymentMethodId} = ${paymentMethodId} AND ${guard}`)
      .toSQL(),
    p.db
      .delete(paymentMethods)
      .where(and(eq(paymentMethods.code, input.code), guard))
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) await classifyDeleteMiss(p.db, input.code)
  } catch (error) {
    if (error instanceof PaymentMethodAdminError) throw error
    mapPaymentMethodWriteError(error)
  }
  return { code: input.code }
}
