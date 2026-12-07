import { paymentMethodChannels, paymentMethods } from "@openmers/db"
import { eq } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { enqueueStatement } from "../../outbox"
import {
  mapPaymentMethodWriteError,
  paymentMethodChangedJob,
  paymentMethodChannelStatements,
  resolveChannelIds,
} from "./statements"
import {
  auditActorOf,
  type PaymentMethodAdminCtx,
  PaymentMethodAdminError,
  type SetPaymentMethodChannelsInput,
} from "./types"

/**
 * Replaces the method's channel set in one `atomic()`: the old links are deleted and the resolved set
 * is inserted. An empty `channelIds` is allowed and means the method is offered nowhere.
 */
export async function setPaymentMethodChannels(
  ctx: PaymentMethodAdminCtx,
  input: SetPaymentMethodChannelsInput,
): Promise<{ code: string; channelIds: string[] }> {
  const p = ctx.platform
  const channelIds = await resolveChannelIds(p.db, input.channelIds)
  const row = (
    await p.db
      .select({ id: paymentMethods.id })
      .from(paymentMethods)
      .where(eq(paymentMethods.code, input.code))
      .limit(1)
  )[0]
  if (!row) throw new PaymentMethodAdminError("NOT_FOUND", "payment method not found")

  const channelPublicIds = [...input.channelIds]
  try {
    await p.atomic([
      p.db
        .delete(paymentMethodChannels)
        .where(eq(paymentMethodChannels.paymentMethodId, row.id))
        .toSQL(),
      ...paymentMethodChannelStatements(input.code, channelIds, ctx.now),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "settings:write",
          entityType: "payment_method",
          entityPublicId: input.code,
          channelId: ctx.channel.id,
          after: { code: input.code, channelIds: channelPublicIds },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
      enqueueStatement(p.db, paymentMethodChangedJob(input.code, ctx.requestId), ctx.now),
    ])
  } catch (error) {
    mapPaymentMethodWriteError(error)
  }
  return { code: input.code, channelIds: channelPublicIds }
}
