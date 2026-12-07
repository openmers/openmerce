import { channels, paymentMethodChannels, paymentMethods } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { PaymentMethodAdminCtx, PaymentMethodDetail } from "./types"

/**
 * Normalized read for admin: the method row plus its channel `public_id`s. `handler_args` is returned
 * as stored (it never holds a secret; provider credentials live in the secrets vault).
 */
export async function getPaymentMethod(
  ctx: Pick<PaymentMethodAdminCtx, "platform">,
  code: string,
): Promise<PaymentMethodDetail | null> {
  const db = ctx.platform.db
  const row = (
    await db.select().from(paymentMethods).where(eq(paymentMethods.code, code)).limit(1)
  )[0]
  if (!row) return null
  const channelRows = await db
    .select({ publicId: channels.publicId })
    .from(paymentMethodChannels)
    .innerJoin(channels, eq(channels.id, paymentMethodChannels.channelId))
    .where(eq(paymentMethodChannels.paymentMethodId, row.id))
    .orderBy(channels.id)
  return {
    code: row.code,
    name: row.name,
    position: row.position,
    handlerCode: row.handlerCode,
    handlerArgs: (row.handlerArgs ?? {}) as Record<string, unknown>,
    checkerCode: row.checkerCode,
    checkerArgs: (row.checkerArgs ?? null) as Record<string, unknown> | null,
    enabled: row.enabled,
    channelIds: channelRows.map((channel) => channel.publicId),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
