import { PaymentMethodAdminError } from "./types"

/** The cursor only carries public fields: the internal `id` never reaches the client. */
export type PaymentMethodCursor = { updatedAt: number; code: string }

const CURSOR_SHAPE = /^(\d{1,16}):(.{1,64})$/

export function encodePaymentMethodCursor(cursor: PaymentMethodCursor): string {
  return `${cursor.updatedAt}:${cursor.code}`
}

export function decodePaymentMethodCursor(value: string): PaymentMethodCursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new PaymentMethodAdminError("INVALID_INPUT", "invalid cursor")
  return { updatedAt: Number(match[1]), code: match[2] as string }
}
