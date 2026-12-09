import { parseVersion, satisfies } from "../compat/checkCompatibility"

export type BuiltInAppInfo = {
  id: string
  compatibility: string
  requires?: readonly string[]
  /** Table names the app creates; each must start with `bia_<id>_`. */
  tables?: readonly string[]
}

/** Startup check of the enabled built-in apps; returns every problem, empty when all is fine. */
export function validateApps(apps: readonly BuiltInAppInfo[], coreVersion: string): string[] {
  const problems: string[] = []
  const core = parseVersion(coreVersion)
  const ids = new Set(apps.map((app) => app.id))
  for (const app of apps) {
    if (!/^[a-z][a-z0-9]{0,29}$/.test(app.id)) problems.push(`App id "${app.id}" is invalid.`)
    for (const table of app.tables ?? []) {
      if (!table.startsWith(`bia_${app.id}_`)) {
        problems.push(`App "${app.id}": table "${table}" must start with "bia_${app.id}_".`)
      }
    }
    for (const required of app.requires ?? []) {
      if (!ids.has(required)) problems.push(`App "${app.id}" requires missing app "${required}".`)
    }
    const ok = core ? satisfies(core, app.compatibility) : null
    if (ok !== true) problems.push(`App "${app.id}" is not compatible with core ${coreVersion}.`)
  }
  return problems
}
