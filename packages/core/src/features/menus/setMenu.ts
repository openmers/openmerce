import { menuItems, menus } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../platform"
import { auditStatement } from "../audit"
import { menuTag } from "../cache"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import {
  mapMenuWriteError,
  menuIdByPublicId,
  menuItemStatements,
  menuVersionGuard,
} from "./statements"
import { auditActorOf, type MenuAdminCtx, MenuError, type SetMenuInput } from "./types"
import { flattenMenuItems, normalizeMenuHandle, normalizeMenuTitle } from "./validation"

type SetMenuResult = { publicId: string; handle: string; version: number }

/**
 * Creates or replaces the whole menu tree in one `atomic()`: old items are deleted, new rows inserted.
 * An existing menu is versioned; a missing `version` uses the stored one but the write still guards it.
 */
export async function setMenu(ctx: MenuAdminCtx, input: SetMenuInput): Promise<SetMenuResult> {
  const p = ctx.platform
  const handle = normalizeMenuHandle(input.handle)
  const title = normalizeMenuTitle(input.title)
  const rows = flattenMenuItems(input.items)
  const existing = (
    await p.db
      .select({ publicId: menus.publicId, version: menus.version })
      .from(menus)
      .where(and(eq(menus.channelId, ctx.channel.id), eq(menus.handle, handle)))
      .limit(1)
  )[0]

  if (existing) {
    const expected = input.version ?? existing.version
    if (expected !== existing.version) {
      throw new MenuError("CONFLICT", "menu was changed by another request")
    }
    const guard = menuVersionGuard(existing.publicId, expected)
    const menuId = menuIdByPublicId(existing.publicId)
    const next = expected + 1
    const stmts: AtomicStatement[] = [
      p.db.delete(menuItems).where(sql`${menuItems.menuId} = ${menuId} AND ${guard}`).toSQL(),
      ...menuItemStatements(menuId, rows, ctx.now, guard),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "menu",
          entityPublicId: existing.publicId,
          channelId: ctx.channel.id,
          after: { publicId: existing.publicId, handle, version: next, items: rows.length },
          requestId: ctx.requestId,
        },
        ctx.now,
        guard,
      ),
      p.db
        .update(menus)
        .set({ title, version: sql`${menus.version} + 1`, updatedAt: ctx.now })
        .where(and(eq(menus.publicId, existing.publicId), eq(menus.version, expected)))
        .toSQL(),
    ]
    try {
      const result = await p.atomic(stmts)
      if (!affected(result, stmts.length - 1)) {
        throw new MenuError("CONFLICT", "menu was changed by another request")
      }
    } catch (error) {
      if (error instanceof MenuError) throw error
      mapMenuWriteError(error)
    }
    await p.purge([menuTag(existing.publicId)])
    return { publicId: existing.publicId, handle, version: next }
  }

  const build = (publicId: string): AtomicStatement[] => {
    const menuId = menuIdByPublicId(publicId)
    return [
      p.db
        .insert(menus)
        .values({
          publicId,
          channelId: ctx.channel.id,
          handle,
          title,
          version: 0,
          createdAt: ctx.now,
          updatedAt: ctx.now,
        })
        .toSQL(),
      ...menuItemStatements(menuId, rows, ctx.now, sql`1 = 1`),
      auditStatement(
        p.db,
        {
          actor: auditActorOf(ctx),
          action: "pages:write",
          entityType: "menu",
          entityPublicId: publicId,
          channelId: ctx.channel.id,
          after: { publicId, handle, version: 0, items: rows.length },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ]
  }

  try {
    const publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.menus })
    await p.purge([menuTag(publicId)])
    return { publicId, handle, version: 0 }
  } catch (error) {
    mapMenuWriteError(error)
  }
}
