import { SeoAdminError } from "./types"

/** Keyset cursor over `(updated_at, from_path)`; carries public fields only. */
export type RedirectCursor = { updatedAt: number; fromPath: string }

const CURSOR_SHAPE = /^(\d{1,16}):(.{1,500})$/

export function encodeRedirectCursor(cursor: RedirectCursor): string {
  return `${cursor.updatedAt}:${cursor.fromPath}`
}

export function decodeRedirectCursor(value: string): RedirectCursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new SeoAdminError("INVALID_INPUT", "invalid cursor")
  return { updatedAt: Number(match[1]), fromPath: match[2] as string }
}
