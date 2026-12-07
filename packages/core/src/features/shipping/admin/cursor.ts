import { ShippingMethodAdminError } from "./types"

/** The cursor only carries public fields: the internal `id` never reaches the client. */
export type ShippingMethodCursor = { updatedAt: number; publicId: string }

const CURSOR_SHAPE = /^(\d{1,16}):([A-Za-z0-9_]{1,64})$/

export function encodeShippingMethodCursor(cursor: ShippingMethodCursor): string {
  return `${cursor.updatedAt}:${cursor.publicId}`
}

export function decodeShippingMethodCursor(value: string): ShippingMethodCursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new ShippingMethodAdminError("INVALID_INPUT", "invalid cursor")
  return { updatedAt: Number(match[1]), publicId: match[2] as string }
}
