export type Operation = { kind: string; code: string }

export class DuplicateOperationCode extends Error {
  constructor(
    readonly kind: string,
    readonly code: string,
  ) {
    super(`duplicate operation code "${code}" for kind "${kind}"`)
    this.name = "DuplicateOperationCode"
  }
}

/** Pure: groups operations as `kind -> code -> operation`; a repeated code within a kind throws. */
export function buildRegistry<T extends Operation>(
  operations: readonly T[],
): Map<string, Map<string, T>> {
  const registry = new Map<string, Map<string, T>>()
  for (const op of operations) {
    const byCode = registry.get(op.kind) ?? new Map<string, T>()
    registry.set(op.kind, byCode)
    if (byCode.has(op.code)) throw new DuplicateOperationCode(op.kind, op.code)
    byCode.set(op.code, op)
  }
  return registry
}
