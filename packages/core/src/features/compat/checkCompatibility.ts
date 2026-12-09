export type Version = readonly [number, number, number]

export type CompatibilityInput = {
  coreVersion: string
  nodeVersion: string
  /** Minimum Node range of this release, e.g. ">=20.11". */
  nodeRange: string
  apps: readonly { name: string; compatibility: string }[]
}

export type CompatibilityResult = { ok: boolean; problems: string[] }

export function parseVersion(text: string): Version | null {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+].*)?$/.exec(text.trim())
  if (!match) return null
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)]
}

function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/**
 * Minimal range check: space-separated comparators (`>=`, `>`, `<=`, `<`, `=`) and `^x.y.z`, all of which
 * must hold. shortcut: no `||`, `~` or x-ranges; use a semver library if built-in apps ever need them.
 * Returns null for a range it cannot read.
 */
export function satisfies(version: Version, range: string): boolean | null {
  const parts = range.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return null
  for (const part of parts) {
    const match = /^(>=|<=|>|<|=|\^)?(.+)$/.exec(part)
    const target = match?.[2] ? parseVersion(match[2]) : null
    if (!match || !target) return null
    const op = match[1] ?? "="
    const c = compare(version, target)
    let ok: boolean
    if (op === "^") {
      const upper: Version =
        target[0] > 0
          ? [target[0] + 1, 0, 0]
          : target[1] > 0
            ? [0, target[1] + 1, 0]
            : [0, 0, target[2] + 1]
      ok = c >= 0 && compare(version, upper) < 0
    } else {
      ok =
        op === ">="
          ? c >= 0
          : op === ">"
            ? c > 0
            : op === "<="
              ? c <= 0
              : op === "<"
                ? c < 0
                : c === 0
    }
    if (!ok) return false
  }
  return true
}

/** Pure upgrade pre-flight: Node version and each built-in app's core range; never throws. */
export function checkCompatibility(input: CompatibilityInput): CompatibilityResult {
  const problems: string[] = []
  const core = parseVersion(input.coreVersion)
  const node = parseVersion(input.nodeVersion)
  if (!core) problems.push(`core version "${input.coreVersion}" is not readable`)
  if (!node) problems.push(`node version "${input.nodeVersion}" is not readable`)
  else if (satisfies(node, input.nodeRange) !== true) {
    problems.push(`node ${input.nodeVersion} does not satisfy ${input.nodeRange}`)
  }
  if (core) {
    for (const app of input.apps) {
      const ok = satisfies(core, app.compatibility)
      if (ok === null)
        problems.push(`app ${app.name}: range "${app.compatibility}" is not readable`)
      else if (!ok)
        problems.push(`app ${app.name} needs core ${app.compatibility}, found ${input.coreVersion}`)
    }
  }
  return { ok: problems.length === 0, problems }
}
