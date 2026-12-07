import { paymentMethodChannels, paymentMethods } from "@openmers/db"
import { and, desc, eq, lt, or, type SQL, sql } from "drizzle-orm"
import { decodePaymentMethodCursor, encodePaymentMethodCursor } from "./cursor"
import type { PaymentMethodAdminCtx, PaymentMethodListItem } from "./types"

export type ListPaymentMethodsInput = {
  cursor?: string
  limit?: number
  enabled?: boolean
}

export const PAYMENT_METHOD_PAGE_DEFAULT = 50
export const PAYMENT_METHOD_PAGE_MAX = 100

export function paymentMethodPageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? PAYMENT_METHOD_PAGE_DEFAULT), PAYMENT_METHOD_PAGE_MAX)
}

/**
 * Keyset page over payment methods linked to the request channel plus unassigned methods (linked to
 * no channel, so they are offered nowhere but stay editable here); methods linked only to other
 * channels are hidden, `(updated_at, code)` descending.
 */
export async function listPaymentMethods(
  ctx: Pick<PaymentMethodAdminCtx, "platform" | "channel">,
  input: ListPaymentMethodsInput = {},
): Promise<{ items: PaymentMethodListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = paymentMethodPageSize(input.limit)
  const filters: SQL[] = [
    or(
      sql`EXISTS (SELECT 1 FROM ${paymentMethodChannels}
        WHERE ${paymentMethodChannels.paymentMethodId} = ${paymentMethods.id}
          AND ${paymentMethodChannels.channelId} = ${ctx.channel.id})`,
      sql`NOT EXISTS (SELECT 1 FROM ${paymentMethodChannels}
        WHERE ${paymentMethodChannels.paymentMethodId} = ${paymentMethods.id})`,
    ) as SQL,
  ]
  if (input.enabled !== undefined) filters.push(eq(paymentMethods.enabled, input.enabled))
  if (input.cursor) {
    const cursor = decodePaymentMethodCursor(input.cursor)
    const older = lt(paymentMethods.updatedAt, cursor.updatedAt)
    const tie = and(
      eq(paymentMethods.updatedAt, cursor.updatedAt),
      lt(paymentMethods.code, cursor.code),
    )
    filters.push(or(older, tie) as SQL)
  }
  const rows = await db
    .select({
      code: paymentMethods.code,
      name: paymentMethods.name,
      position: paymentMethods.position,
      handlerCode: paymentMethods.handlerCode,
      handlerArgs: paymentMethods.handlerArgs,
      checkerCode: paymentMethods.checkerCode,
      checkerArgs: paymentMethods.checkerArgs,
      enabled: paymentMethods.enabled,
      createdAt: paymentMethods.createdAt,
      updatedAt: paymentMethods.updatedAt,
    })
    .from(paymentMethods)
    .where(and(...filters))
    .orderBy(desc(paymentMethods.updatedAt), desc(paymentMethods.code))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page.map((row) => ({
      code: row.code,
      name: row.name,
      position: row.position,
      handlerCode: row.handlerCode,
      handlerArgs: (row.handlerArgs ?? {}) as Record<string, unknown>,
      checkerCode: row.checkerCode,
      checkerArgs: (row.checkerArgs ?? null) as Record<string, unknown> | null,
      enabled: row.enabled,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
    nextCursor: rows.length > limit && last ? encodePaymentMethodCursor(last) : null,
  }
}
