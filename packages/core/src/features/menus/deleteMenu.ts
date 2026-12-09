import { menuItems, menus } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import { type AtomicStatement, affected } from "../../platform"
import { auditStatement } from "../audit"
import { menuTag } from "../cache"
import { mapMenuWriteError } from "./statements"
import { auditActorOf, type MenuAdminCtx, MenuError } from "./types"
import { normalizeMenuHandle } from "./validation"

/** Hard-deletes the menu and its items in one `atomic()`; the storefront no longer sees it. */
export async function deleteMenu(ctx: MenuAdminCtx, handle: string): Promise<{ publicId: string }> {
  const p = ctx.platform
  const normalized = normalizeMenuHandle(handle)
  const row = (
    await p.db
      .select({ id: menus.id, publicId: menus.publicId })
      .from(menus)
      .where(and(eq(menus.channelId, ctx.channel.id), eq(menus.handle, normalized)))
      .limit(1)
  )[0]
  if (!row) throw new MenuError("NOT_FOUND", "menu not found")

  const stmts: AtomicStatement[] = [
    p.db.delete(menuItems).where(eq(menuItems.menuId, row.id)).toSQL(),
    p.db.delete(menus).where(eq(menus.id, row.id)).toSQL(),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "pages:delete",
        entityType: "menu",
        entityPublicId: row.publicId,
        channelId: ctx.channel.id,
        after: { publicId: row.publicId, handle: normalized, deleted: true },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
  ]

  try {
    const result = await p.atomic(stmts)
    if (!affected(result, 1)) throw new MenuError("NOT_FOUND", "menu not found")
  } catch (error) {
    if (error instanceof MenuError) throw error
    mapMenuWriteError(error)
  }
  await p.purge([menuTag(row.publicId)])
  return { publicId: row.publicId }
}
