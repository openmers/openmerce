import { menuItems, menus } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import { type AtomicStatement, guardedInsertStatement } from "../../platform"
import { MenuError } from "./types"
import type { FlatMenuItem } from "./validation"

export function menuIdByPublicId(publicId: string): SQL {
  return sql`(SELECT ${menus.id} FROM ${menus} WHERE ${menus.publicId} = ${publicId})`
}

export function menuVersionGuard(publicId: string, version: number): SQL {
  return sql`EXISTS (SELECT 1 FROM ${menus}
    WHERE ${menus.publicId} = ${publicId} AND ${menus.version} = ${version})`
}

/** Id of the item at a root-relative index path; parents are inserted first on the same menu. */
function menuItemIdSql(menuId: SQL, path: readonly number[]): SQL {
  let query = sql`(SELECT ${menuItems.id} FROM ${menuItems}
    WHERE ${menuItems.menuId} = ${menuId}
      AND ${menuItems.parentId} IS NULL
      AND ${menuItems.position} = ${path[0]})`
  for (let depth = 1; depth < path.length; depth += 1) {
    query = sql`(SELECT ${menuItems.id} FROM ${menuItems}
      WHERE ${menuItems.menuId} = ${menuId}
        AND ${menuItems.parentId} = ${query}
        AND ${menuItems.position} = ${path[depth]})`
  }
  return query
}

/** Inserts the flattened tree level by level so each parent row exists before its children. */
export function menuItemStatements(
  menuId: SQL,
  rows: readonly FlatMenuItem[],
  now: number,
  guard: SQL,
): AtomicStatement[] {
  return [...rows]
    .sort((a, b) => a.path.length - b.path.length)
    .map((row) => {
      const parentPath = row.path.slice(0, -1)
      return guardedInsertStatement(
        menuItems,
        {
          menuId,
          parentId: parentPath.length > 0 ? menuItemIdSql(menuId, parentPath) : null,
          position: row.position,
          label: row.label,
          targetType: row.targetType,
          target: row.target,
          createdAt: now,
          updatedAt: now,
        },
        guard,
      )
    })
}

/** Maps SQLite constraint errors to expected menu errors; others are rethrown. */
export function mapMenuWriteError(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (/UNIQUE/i.test(message) && /menus/i.test(message)) {
    throw new MenuError("CONFLICT", "menu handle is already used")
  }
  throw error
}
