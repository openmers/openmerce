import { type FilterNode, inheritedAncestorIds } from "./resolveFilters"

/**
 * Effective variant set of a collection: its own manual membership intersected with every ancestor it
 * inherits from. Manual membership is the only filter source until rule filters exist, so an inheriting
 * collection is the documented "intersection → subset" of its ancestors.
 */
export function effectiveVariantIds(
  collection: FilterNode,
  members: ReadonlyMap<number, ReadonlySet<number>>,
  byId: ReadonlyMap<number, FilterNode>,
): Set<number> {
  const own = members.get(collection.id) ?? new Set<number>()
  const ancestors = inheritedAncestorIds(collection, byId)
  if (ancestors.length === 0) return new Set(own)
  const effective = new Set<number>()
  for (const variantId of own) {
    if (ancestors.every((id) => members.get(id)?.has(variantId))) effective.add(variantId)
  }
  return effective
}

/**
 * Drops `(variant, collection)` pairs whose collection inherits a filter from an ancestor that does not
 * contain the same variant. The input is the full membership of a variant chunk, so ancestors appear.
 */
export function filterInheritedMemberships(
  rows: readonly { variantId: number; collectionId: number }[],
  byId: ReadonlyMap<number, FilterNode>,
): { variantId: number; collectionId: number }[] {
  const byVariant = new Map<number, Set<number>>()
  for (const row of rows) {
    const set = byVariant.get(row.variantId) ?? new Set<number>()
    set.add(row.collectionId)
    byVariant.set(row.variantId, set)
  }
  return rows.filter((row) => {
    const variantCollections = byVariant.get(row.variantId)
    const node = byId.get(row.collectionId)
    if (!variantCollections || !node) return false
    return inheritedAncestorIds(node, byId).every((id) => variantCollections.has(id))
  })
}
