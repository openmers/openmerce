import { collections } from "@openmers/db"
import { inArray } from "drizzle-orm"
import type { Db } from "../../../platform"
import type { FilterNode } from "./resolveFilters"

/**
 * Loads the given collections and every ancestor filter resolution needs. The walk follows `parent_id`
 * upward in rounds, so it reads what the tree actually has rather than assuming the depth cap.
 */
export async function loadFilterNodes(
  db: Db,
  ids: readonly number[],
): Promise<Map<number, FilterNode>> {
  const nodes = new Map<number, FilterNode>()
  let frontier = [...new Set(ids)]
  while (frontier.length > 0) {
    const rows = await db
      .select({
        id: collections.id,
        parentId: collections.parentId,
        inheritFilters: collections.inheritFilters,
        filters: collections.filters,
      })
      .from(collections)
      .where(inArray(collections.id, frontier))
    const next: number[] = []
    for (const row of rows) {
      if (nodes.has(row.id)) continue
      nodes.set(row.id, row)
      if (row.parentId !== null && !nodes.has(row.parentId)) next.push(row.parentId)
    }
    frontier = [...new Set(next)]
  }
  return nodes
}
