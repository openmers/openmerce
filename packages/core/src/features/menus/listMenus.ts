import { menus } from "@openmers/db"
import { and, eq, lt, or, type SQL, sql } from "drizzle-orm"
import type { MenuAdminCtx, MenuListItem } from "./types"
import { MenuError } from "./types"

export type ListMenusInput = { cursor?: string; limit?: number }

export const MENU_PAGE_DEFAULT = 50
export const MENU_PAGE_MAX = 100

function pageSize(limit: number | undefined): number {
  return Math.min(Math.max(1, limit ?? MENU_PAGE_DEFAULT), MENU_PAGE_MAX)
}

type Cursor = { createdAt: number; publicId: string }
const CURSOR_SHAPE = /^(\d{1,15}):([A-Za-z0-9_]{1,64})$/

function decodeCursor(value: string): Cursor {
  const match = CURSOR_SHAPE.exec(value)
  if (!match) throw new MenuError("INVALID_INPUT", "invalid cursor")
  return { createdAt: Number(match[1]), publicId: match[2] as string }
}

/** Keyset page over `(created_at, public_id)` descending, scoped to the current channel. */
export async function listMenus(
  ctx: Pick<MenuAdminCtx, "platform" | "channel">,
  input: ListMenusInput = {},
): Promise<{ items: MenuListItem[]; nextCursor: string | null }> {
  const db = ctx.platform.db
  const limit = pageSize(input.limit)
  const filters: SQL[] = [eq(menus.channelId, ctx.channel.id)]
  if (input.cursor) {
    const cursor = decodeCursor(input.cursor)
    filters.push(
      or(
        lt(menus.createdAt, cursor.createdAt),
        and(eq(menus.createdAt, cursor.createdAt), lt(menus.publicId, cursor.publicId)),
      ) as SQL,
    )
  }

  const rows = await db
    .select({
      publicId: menus.publicId,
      handle: menus.handle,
      title: menus.title,
      version: menus.version,
      createdAt: menus.createdAt,
      updatedAt: menus.updatedAt,
    })
    .from(menus)
    .where(and(...filters))
    .orderBy(sql`${menus.createdAt} DESC`, sql`${menus.publicId} DESC`)
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return {
    items: page,
    nextCursor: rows.length > limit && last ? `${last.createdAt}:${last.publicId}` : null,
  }
}
