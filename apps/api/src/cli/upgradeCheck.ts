#!/usr/bin/env node
import { pathToFileURL } from "node:url"
import { type CompatibilityInput, checkCompatibility } from "@openmers/core"
import { compatibilityInput } from "../boot/compat"

export type UpgradeCheckArgs = { check: true }

/** `openmers upgrade --check`: no other flags; a bare invocation is treated as `--check`. */
export function parseUpgradeCheckArgs(argv: readonly string[]): UpgradeCheckArgs {
  for (const arg of argv) {
    if (arg !== "--check") throw new Error(`unknown argument: ${arg}`)
  }
  return { check: true }
}

/**
 * Prints the compatibility report without changing anything. Returns 0 when compatible, 1 on the
 * first summary with every incompatibility listed (the operator updates the app or Node).
 */
export function runUpgradeCheck(
  input: CompatibilityInput,
  log: (line: string) => void = console.log,
  error: (line: string) => void = console.error,
): number {
  const result = checkCompatibility(input)
  if (result.ok) {
    log(`compatibility ok: core ${input.coreVersion}, node ${input.nodeVersion}`)
    return 0
  }
  for (const problem of result.problems) error(`compatibility: ${problem}`)
  return 1
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  log: (line: string) => void = console.log,
  error: (line: string) => void = console.error,
  input: CompatibilityInput = compatibilityInput(),
): Promise<number> {
  try {
    parseUpgradeCheckArgs(argv)
  } catch (cause) {
    error(cause instanceof Error ? cause.message : String(cause))
    return 2
  }
  return runUpgradeCheck(input, log, error)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main()
}
