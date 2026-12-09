export type PermissionDiff = { added: string[]; removed: string[]; needsReapproval: boolean }

/** Only a wider permission set needs the owner's approval again; dropping scopes does not. */
export function diffPermissions(
  previous: readonly string[],
  next: readonly string[],
): PermissionDiff {
  const before = new Set(previous)
  const after = new Set(next)
  const added = [...after].filter((permission) => !before.has(permission)).sort()
  const removed = [...before].filter((permission) => !after.has(permission)).sort()
  return { added, removed, needsReapproval: added.length > 0 }
}
