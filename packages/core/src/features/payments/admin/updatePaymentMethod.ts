import { paymentMethods } from "@openmers/db"
import { eq } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../../platform"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  assertNoSecretArgs,
  assertPosition,
  mapPaymentMethodWriteError,
  normalizeCheckerCode,
  paymentMethodChangedJob,
  paymentMethodExistsGuard,
  validateChecker,
  validateHandler,
} from "./statements"
import {
  auditActorOf,
  type PaymentMethodAdminCtx,
  PaymentMethodAdminError,
  type UpdatePaymentMethodInput,
} from "./types"

/**
 * Update: every code/argument pair is revalidated and the effective handler pair is checked before the
 * write. There is no version column on `payment_methods`, so this is last-write-wins; a concurrently
 * deleted row writes nothing and returns `NOT_FOUND`.
 */
export async function updatePaymentMethod(
  ctx: PaymentMethodAdminCtx,
  input: UpdatePaymentMethodInput,
): Promise<{ code: string }> {
  const p = ctx.platform
  const patch = input.patch
  const row = (
    await p.db.select().from(paymentMethods).where(eq(paymentMethods.code, input.code)).limit(1)
  )[0]
  if (!row) throw new PaymentMethodAdminError("NOT_FOUND", "payment method not found")

  const update: Partial<typeof paymentMethods.$inferInsert> = {}
  if (patch.name !== undefined) {
    const name = patch.name.trim()
    if (name.length === 0) {
      throw new PaymentMethodAdminError("INVALID_INPUT", "name cannot be empty")
    }
    update.name = name
  }
  assertPosition(patch.position)
  if (patch.position !== undefined) update.position = patch.position
  if (patch.enabled !== undefined) update.enabled = patch.enabled

  if (patch.handlerCode !== undefined || patch.handlerArgs !== undefined) {
    const code = patch.handlerCode !== undefined ? patch.handlerCode.trim() : row.handlerCode
    if (code.length === 0) {
      throw new PaymentMethodAdminError("INVALID_INPUT", "handler code cannot be empty")
    }
    const args = patch.handlerArgs !== undefined ? patch.handlerArgs : row.handlerArgs
    update.handlerCode = code
    update.handlerArgs = validateHandler(code, args)
  }

  if (patch.checkerCode !== undefined || patch.checkerArgs !== undefined) {
    assertNoSecretArgs(patch.checkerArgs, "checker args")
    const code =
      patch.checkerCode !== undefined ? normalizeCheckerCode(patch.checkerCode) : row.checkerCode
    if (code === null) {
      update.checkerCode = null
      update.checkerArgs = null
    } else {
      const args = patch.checkerArgs !== undefined ? patch.checkerArgs : row.checkerArgs
      update.checkerCode = code
      update.checkerArgs = validateChecker(code, args)
    }
  }

  const guard = paymentMethodExistsGuard(input.code)
  const stmts: AtomicStatement[] = [
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "settings:write",
        entityType: "payment_method",
        entityPublicId: input.code,
        channelId: ctx.channel.id,
        after: { code: input.code, fields: Object.keys(update) },
        requestId: ctx.requestId,
      },
      ctx.now,
      guard,
    ),
    enqueueStatement(p.db, paymentMethodChangedJob(input.code, ctx.requestId), ctx.now, guard),
    p.db
      .update(paymentMethods)
      .set({ ...update, updatedAt: ctx.now })
      .where(eq(paymentMethods.code, input.code))
      .toSQL(),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, stmts.length - 1)) {
      throw new PaymentMethodAdminError("NOT_FOUND", "payment method not found")
    }
  } catch (error) {
    if (error instanceof PaymentMethodAdminError) throw error
    mapPaymentMethodWriteError(error)
  }
  return { code: input.code }
}
