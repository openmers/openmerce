import { collections } from "@openmers/db"
import { and, asc, eq, gt, inArray, isNull, type SQL } from "drizzle-orm"
import type { AtomicStatement, Db } from "../../../platform"
import { memberProductPublicIds } from "./membershipStatements"
import { MAX_FILTER_DEPTH } from "./resolveFilters"
import { reindexStatements } from "./statements"

/** Collections visited per page while walking one branch (never the whole table). */
export const RECOMPUTE_PAGE_MAX = 100

/** Children that inherit their parent, keyset-paged by id; depth is capped by the tree itself. */
async function inheritingChildren(db: Db, parentIds: readonly number[]): Promise<number[]> {
  const found: number[] = []
  let after = 0
  for (;;) {
    const rows = await db
      .select({ id: collections.id })
      .from(collections)
      .where(
        and(
          inArray(collections.parentId, [...parentIds]),
          eq(collections.inheritFilters, true),
          isNull(collections.deletedAt),
          gt(collections.id, after),
        ),
      )
      .orderBy(asc(collections.id))
      .limit(RECOMPUTE_PAGE_MAX)
    found.push(...rows.map((row) => row.id))
    if (rows.length < RECOMPUTE_PAGE_MAX) return found
    after = rows[rows.length - 1]?.id ?? after
  }
}

/**
 * Reindex statements for the products of every descendant that inherits from the changed collection.
 * Only the branch below `collectionId` is walked, one level at a time; a child propagates the change
 * further only when it itself inherits. Callers merge the result into their own atomic write.
 */
export async function inheritedBranchReindexStatements(
  db: Db,
  collectionId: number,
  now: number,
  requestId?: string,
  guard?: SQL,
): Promise<AtomicStatement[]> {
  const out: AtomicStatement[] = []
  let frontier = [collectionId]
  let depth = 1
  while (frontier.length > 0 && depth < MAX_FILTER_DEPTH) {
    const children = await inheritingChildren(db, frontier)
    for (const childId of children) {
      const productIds = await memberProductPublicIds(db, childId)
      out.push(...reindexStatements(db, productIds, now, requestId, guard))
    }
    frontier = children
    depth += 1
  }
  return out
}
