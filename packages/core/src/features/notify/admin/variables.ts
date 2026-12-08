// Variable names the template language can read from a type's sample data. Inside `{{#each}}` the
// engine reads item fields without the array prefix, so a list shows as `#each lines`, `name`, ...

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function walk(value: unknown, prefix: string, out: Set<string>): void {
  if (Array.isArray(value)) {
    if (prefix) out.add(`#each ${prefix}`)
    const [first] = value
    if (first !== undefined) walk(first, "", out)
    return
  }
  if (isRecord(value)) {
    if (prefix) out.add(prefix)
    for (const [key, child] of Object.entries(value)) {
      walk(child, prefix ? `${prefix}.${key}` : key, out)
    }
    return
  }
  if (prefix) out.add(prefix)
}

/** Stable, de-duplicated variable paths available from `sample`. */
export function variableNames(sample: unknown): string[] {
  const out = new Set<string>()
  walk(sample, "", out)
  return [...out]
}
