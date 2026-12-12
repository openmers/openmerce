import { menus } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { AtomicStatement, Db } from "../../platform"
import { auditStatement } from "../audit"
import { menuTag } from "../cache"
import { insertWithPublicId, PUBLIC_ID_PREFIXES } from "../ids"
import { getMenu } from "./getMenu"
import { mapMenuWriteError, menuIdByPublicId, menuItemStatements } from "./statements"
import { auditActorOf, type MenuAdminCtx, MenuError } from "./types"
import { flattenMenuItems } from "./validation"

const MAX_HANDLE = 40
const MAX_TITLE = 200

/** `<handle>-copy`, then `-copy-2`, `-copy-3`, ...; the base is trimmed to stay within 40 chars. */
async function freeHandle(db: Db, channelId: number, handle: string): Promise<string> {
  for (let number = 1; ; number += 1) {
    const suffix = number === 1 ? "-copy" : `-copy-${number}`
    const candidate = `${handle.slice(0, MAX_HANDLE - suffix.length)}${suffix}`
    const taken = await db
      .select({ id: menus.id })
      .from(menus)
      .where(and(eq(menus.channelId, channelId), eq(menus.handle, candidate)))
      .limit(1)
    if (taken.length === 0) return candidate
  }
}

/**
 * Copy of a menu and its whole item tree in the same channel (a menu belongs to one channel), under
 * a free `-copy` handle and a " (copy)" title. Insert only: a racing handle maps to `CONFLICT`.
 */
export async function duplicateMenu(
  ctx: MenuAdminCtx,
  input: { handle: string },
): Promise<{ publicId: string; handle: string; version: number }> {
  const p = ctx.platform
  const source = await getMenu(ctx, input.handle)
  if (!source) throw new MenuError("NOT_FOUND", "menu not found")
  const handle = await freeHandle(p.db, ctx.channel.id, source.handle)
  const title = `${source.title.slice(0, MAX_TITLE - 7)} (copy)`
  const rows = flattenMenuItems(source.items)

  const build = (publicId: string): AtomicStatement[] => [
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
    ...menuItemStatements(menuIdByPublicId(publicId), rows, ctx.now, sql`1 = 1`),
    auditStatement(
      p.db,
      {
        actor: auditActorOf(ctx),
        action: "pages:write",
        entityType: "menu",
        entityPublicId: publicId,
        channelId: ctx.channel.id,
        after: {
          publicId,
          handle,
          version: 0,
          items: rows.length,
          duplicatedFrom: source.publicId,
        },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
  ]

  try {
    const publicId = await insertWithPublicId(p, build, { prefix: PUBLIC_ID_PREFIXES.menus })
    await p.purge([menuTag(publicId)])
    return { publicId, handle, version: 0 }
  } catch (error) {
    mapMenuWriteError(error)
  }
}
