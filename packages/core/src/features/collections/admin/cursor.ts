import { CollectionError } from "./types"

/** The cursor only carries public fields: the internal `id` never reaches the client. */
export type CollectionCursor = { position: number; publicId: string }

const CURSOR_SHAPE = /^(\d{1,10}):([A-Za-z0-9_]{1,64})$/

export function encodeCollectionCursor(cursor: CollectionCursor): string {
  return `${cursor.position}:${cursor.publicId}`
}

export function decodeCollectionCursor(value: string): CollectionCursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new CollectionError("INVALID_INPUT", "invalid cursor")
  return { position: Number(match[1]), publicId: match[2] as string }
}
