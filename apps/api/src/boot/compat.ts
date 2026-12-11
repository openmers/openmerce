import {
  type CompatibilityInput,
  type CompatibilityResult,
  checkCompatibility,
} from "@openmers/core"
import apiPackage from "../../package.json"

/**
 * Lowest Node version this release supports (root `package.json` engines). Kept as a range so the
 * pure compatibility check can compare it with the running Node version.
 */
export const MINIMUM_NODE_RANGE = ">=22"

/** One enabled built-in app and the core range it declares. */
export type CompatApp = { name: string; compatibility: string }

/**
 * Builds the compatibility input. Every `@openmers/*` package ships with the same number, so the API
 * package version is the core version of this build. Built-in apps default to none until the store
 * build passes its enabled apps here.
 */
export function compatibilityInput(apps: readonly CompatApp[] = []): CompatibilityInput {
  return {
    coreVersion: apiPackage.version,
    nodeVersion: process.versions.node,
    nodeRange: MINIMUM_NODE_RANGE,
    apps,
  }
}

/** Logs one warning per problem; never throws, so a caller can always continue. */
export function warnCompatibilityProblems(
  result: CompatibilityResult,
  warn: (line: string) => void = console.warn,
): void {
  for (const problem of result.problems) warn(`compatibility warning: ${problem}`)
}

/**
 * Startup pre-flight: reports every incompatibility as a warning and never blocks the process. This
 * is intentionally advisory; the operator sees the problem before migrations run and decides.
 */
export function runBootCompatibilityCheck(
  apps: readonly CompatApp[] = [],
  warn: (line: string) => void = console.warn,
): CompatibilityResult {
  const result = checkCompatibility(compatibilityInput(apps))
  warnCompatibilityProblems(result, warn)
  return result
}
