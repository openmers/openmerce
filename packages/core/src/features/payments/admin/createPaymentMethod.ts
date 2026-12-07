import { paymentMethodChannels, paymentMethods } from "@openmers/db"
import { sql } from "drizzle-orm"
import { guardedInsertStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  assertNoSecretArgs,
  assertPosition,
  mapPaymentMethodWriteError,
  normalizeCheckerCode,
  paymentMethodChangedJob,
  paymentMethodIdByCode,
  validateChecker,
  validateHandler,
} from "./statements"
import {
  auditActorOf,
  type CreatePaymentMethodInput,
  type PaymentMethodAdminCtx,
  PaymentMethodAdminError,
} from "./types"

/**
 * Payment method + default channel link + audit + `payment_method.changed` in one `atomic()`. A new
 * method is linked to the caller's channel; use `setPaymentMethodChannels` for other channels or an
 * empty set. Handler and checker codes/arguments are validated against the built-in registries first.
 */
export async function createPaymentMethod(
  ctx: PaymentMethodAdminCtx,
  input: CreatePaymentMethodInput,
): Promise<{ code: string }> {
  const p = ctx.platform
  const code = input.code.trim()
  if (code.length === 0) {
    throw new PaymentMethodAdminError("INVALID_INPUT", "code cannot be empty")
  }
  const name = input.name.trim()
  if (name.length === 0) {
    throw new PaymentMethodAdminError("INVALID_INPUT", "name cannot be empty")
  }
  const handlerCode = input.handlerCode.trim()
  if (handlerCode.length === 0) {
    throw new PaymentMethodAdminError("INVALID_INPUT", "handler code cannot be empty")
  }
  assertPosition(input.position)
  const handlerArgs = validateHandler(handlerCode, input.handlerArgs ?? {})
  assertNoSecretArgs(input.checkerArgs, "checker args")
  const checkerCode = normalizeCheckerCode(input.checkerCode)
  const checkerArgs = checkerCode === null ? null : validateChecker(checkerCode, input.checkerArgs)

  const stmts = [
    p.db
      .insert(paymentMethods)
      .values({
        code,
        name,
        position: input.position ?? 0,
        handlerCode,
        handlerArgs,
        checkerCode,
        checkerArgs,
        enabled: input.enabled ?? true,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    guardedInsertStatement(
      paymentMethodChannels,
      {
        paymentMethodId: paymentMethodIdByCode(code),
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
        entityType: "payment_method",
        entityPublicId: code,
        channelId: ctx.channel.id,
        after: { code, name, handlerCode, channels: [ctx.channel.id] },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
    enqueueStatement(p.db, paymentMethodChangedJob(code, ctx.requestId), ctx.now),
  ]

  try {
    await p.atomic(stmts)
  } catch (error) {
    mapPaymentMethodWriteError(error)
  }
  return { code }
}
