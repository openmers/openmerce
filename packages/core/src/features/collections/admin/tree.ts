import { collections } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import type { Db } from "../../../platform"
import { CollectionError } from "./types"

export const MAX_DEPTH = 3

type TreeRow = { id: number; parentId: number | null }

/** Depth of a collection (root = 1) by walking its parent chain; unknown/deleted ids count as absent. */
export async function depthOf(db: Db, id: number): Promise<number> {
  let depth = 1
  let current: number | null = id
  while (current !== null) {
    const row: TreeRow | undefined = (
      await db
        .select({ id: collections.id, parentId: collections.parentId })
        .from(collections)
        .where(and(eq(collections.id, current), isNull(collections.deletedAt)))
        .limit(1)
    )[0]
    if (!row) throw new CollectionError("NOT_FOUND", "collection not found")
    if (row.parentId === null) return depth
    current = row.parentId
    depth += 1
    if (depth > MAX_DEPTH + 1) break
  }
  return depth
}

/** Height of a collection's subtree (a leaf = 1); used to keep a move within the depth cap. */
export async function subtreeHeight(db: Db, id: number): Promise<number> {
  const children = await db
    .select({ id: collections.id })
    .from(collections)
    .where(and(eq(collections.parentId, id), isNull(collections.deletedAt)))
  if (children.length === 0) return 1
  let tallest = 0
  for (const child of children) {
    tallest = Math.max(tallest, await subtreeHeight(db, child.id))
  }
  return tallest + 1
}

/** True when `candidate` sits on the ancestor chain of `id` (a move under it would create a cycle). */
export async function isAncestor(db: Db, candidate: number, id: number): Promise<boolean> {
  let current: number | null = id
  while (current !== null) {
    if (current === candidate) return true
    const row: TreeRow | undefined = (
      await db
        .select({ id: collections.id, parentId: collections.parentId })
        .from(collections)
        .where(eq(collections.id, current))
        .limit(1)
    )[0]
    current = row?.parentId ?? null
  }
  return false
}
