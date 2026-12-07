import { PromotionAdminError } from "./types"

/** The cursor only carries public fields: the internal `id` never reaches the client. */
export type PromotionCursor = { updatedAt: number; publicId: string }

const CURSOR_SHAPE = /^(\d{1,16}):([A-Za-z0-9_]{1,64})$/

export function encodePromotionCursor(cursor: PromotionCursor): string {
  return `${cursor.updatedAt}:${cursor.publicId}`
}

export function decodePromotionCursor(value: string): PromotionCursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new PromotionAdminError("INVALID_INPUT", "invalid cursor")
  return { updatedAt: Number(match[1]), publicId: match[2] as string }
}
