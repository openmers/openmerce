/** One stored collection filter operation; `args` is opaque to the resolver. */
export type CollectionFilterOp = { code: string; args: Record<string, unknown> }

/** The fields filter resolution needs; a subset of a `collections` row. */
export type FilterNode = {
  id: number
  parentId: number | null
  inheritFilters: boolean
  filters: readonly CollectionFilterOp[] | null
}

/** Collections nest at most three levels (root = 1), so a chain never includes a fourth node. */
export const MAX_FILTER_DEPTH = 3

/**
 * Ancestors a collection inherits from, nearest first. The current node's `inheritFilters` decides
 * whether its parent joins; the walk then stops at the first ancestor that does not inherit, at a
 * missing parent, on a cycle, or at the depth cap.
 */
function inheritingChain(
  collection: FilterNode,
  byId: ReadonlyMap<number, FilterNode>,
): FilterNode[] {
  const chain: FilterNode[] = []
  const seen = new Set<number>([collection.id])
  let current = collection
  let depth = 1
  while (current.inheritFilters && current.parentId !== null && depth < MAX_FILTER_DEPTH) {
    const parent = byId.get(current.parentId)
    if (!parent || seen.has(parent.id)) break
    seen.add(parent.id)
    chain.push(parent)
    current = parent
    depth += 1
  }
  return chain
}

/**
 * Effective filter set: the collection's own filters followed by those of every ancestor it inherits
 * from. Filters are ANDed by consumers, so order only keeps own filters first.
 */
export function resolveFilters(
  collection: FilterNode,
  byId: ReadonlyMap<number, FilterNode>,
): CollectionFilterOp[] {
  return [
    ...(collection.filters ?? []),
    ...inheritingChain(collection, byId).flatMap((node) => node.filters ?? []),
  ]
}

/** Internal ids of the ancestors whose filters (and membership) the collection also applies. */
export function inheritedAncestorIds(
  collection: FilterNode,
  byId: ReadonlyMap<number, FilterNode>,
): number[] {
  return inheritingChain(collection, byId).map((node) => node.id)
}
