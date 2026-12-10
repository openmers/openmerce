import { collectionVariants, productVariants } from "@openmers/db"
import { inArray } from "drizzle-orm"
import { type Db, inChunks } from "../../../platform"
import { effectiveVariantIds } from "./effectiveMembership"
import { loadFilterNodes } from "./filterNodes"
import { inheritedAncestorIds } from "./resolveFilters"

/**
 * Per-collection product counts after inheritance: an inheriting collection counts only variants that
 * its ancestors also contain. Reads the page's collections plus their ancestors, not the whole table.
 */
export async function effectiveProductCounts(
  db: Db,
  ids: readonly number[],
): Promise<Map<number, number>> {
  const counts = new Map<number, number>()
  if (ids.length === 0) return counts
  const nodes = await loadFilterNodes(db, ids)
  const ancestorIds = new Set<number>()
  for (const id of ids) {
    const node = nodes.get(id)
    if (!node) continue
    for (const ancestor of inheritedAncestorIds(node, nodes)) ancestorIds.add(ancestor)
  }
  const scoped = [...new Set([...ids, ...ancestorIds])]
  const memberRows = await inChunks(scoped, (chunk) =>
    db
      .select({
        collectionId: collectionVariants.collectionId,
        variantId: collectionVariants.variantId,
      })
      .from(collectionVariants)
      .where(inArray(collectionVariants.collectionId, chunk)),
  )
  const members = new Map<number, Set<number>>()
  for (const row of memberRows) {
    const set = members.get(row.collectionId) ?? new Set<number>()
    set.add(row.variantId)
    members.set(row.collectionId, set)
  }
  const variantIds = [...new Set(memberRows.map((row) => row.variantId))]
  const variantRows = await inChunks(variantIds, (chunk) =>
    db
      .select({ id: productVariants.id, productId: productVariants.productId })
      .from(productVariants)
      .where(inArray(productVariants.id, chunk)),
  )
  const productOf = new Map(variantRows.map((row) => [row.id, row.productId]))
  for (const id of ids) {
    const node = nodes.get(id)
    if (!node) {
      counts.set(id, 0)
      continue
    }
    const products = new Set<number>()
    for (const variantId of effectiveVariantIds(node, members, nodes)) {
      const productId = productOf.get(variantId)
      if (productId !== undefined) products.add(productId)
    }
    counts.set(id, products.size)
  }
  return counts
}
